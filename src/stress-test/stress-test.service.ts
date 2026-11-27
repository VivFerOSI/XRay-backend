import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { StressTestSubmission } from './stress-test.entity';
import { SubmitStressTestDto } from './dto/submit-stress-test.dto';
import { computeResult, StressResult } from './scoring';
import { AssessmentsService } from './assessments.service';
import { allQuestions, type Assessment } from './types';
import { EmailService } from '../email/email.service';
import { buildStressTestPdf } from '../pdf/stress-test-pdf';

@Injectable()
export class StressTestService {
  private readonly logger = new Logger(StressTestService.name);

  constructor(
    @InjectRepository(StressTestSubmission)
    private readonly repo: Repository<StressTestSubmission>,
    private readonly email: EmailService,
    private readonly assessments: AssessmentsService,
  ) {}

  /**
   * Contenido para armar el formulario (sin puntajes ni textos de devolución).
   *
   * En la segunda vuelta (`seguimiento`) el cuestionario es el mismo, pero se
   * suman las preguntas retrospectivas —una por pilar— y cambian las preguntas
   * abiertas. Por eso se decide acá y no en el frontend: el servidor también
   * valida el envío contra lo que corresponda.
   */
  async getContent(key?: string, seguimiento = false) {
    const a = await this.assessments.obtener(key);
    const enSeguimiento = seguimiento && !!a.seguimiento?.activo;
    return {
      key: a.key,
      title: a.title,
      intro: a.intro,
      // Presentación de la pantalla inicial. Opcionales: el cuestionario del
      // emprendimiento sólo tiene `intro`.
      nombrePublico: a.nombrePublico ?? a.title,
      subtitulo: a.subtitulo,
      orientadoA: a.orientadoA,
      explora: a.explora,
      aporta: a.aporta,
      orgFieldsTitle: a.orgFieldsTitle,
      orgFields: a.orgFields,
      scale: a.scale,
      pilares: a.pilares.map((p) => ({
        key: p.key,
        name: p.name,
        questions: p.questions,
      })),
      norte: {
        question: a.norteQuestion,
        options: a.norteOptions.map((o) => ({ key: o.key, label: o.label })),
      },
      // Las abiertas de la segunda vuelta reemplazan a las de la primera:
      // "¿Qué cambió?" en lugar de la pregunta inicial.
      preguntasAbiertas: enSeguimiento
        ? (a.seguimiento?.preguntasAbiertas ?? [])
        : (a.preguntasAbiertas ?? []),
      seguimiento: enSeguimiento
        ? {
            intro: a.seguimiento?.intro ?? '',
            escala: a.seguimiento?.escala ?? [],
            // La pregunta es la misma para todos los pilares, con el nombre
            // del pilar adentro.
            preguntas: a.pilares.map((p) => ({
              pilarKey: p.key,
              texto: (
                a.seguimiento?.preguntaPorPilar ??
                'Comparado con la medición anterior, en {pilar} hoy está…'
              ).replace('{pilar}', p.name),
            })),
          }
        : null,
    };
  }

  /**
   * Recupera un informe ya enviado, para el enlace permanente que va en el
   * correo (`/autoevaluacion/resultado/:id`). El resultado se recalcula desde
   * las respuestas guardadas, así una corrección de textos o de bandas en la
   * definición del cuestionario se refleja también en los informes viejos.
   *
   * Solo devuelve lo necesario para mostrar la devolución: nada de email ni
   * teléfono, porque el enlace es público para quien tenga el UUID.
   */
  async getSubmission(id: string) {
    const submission = await this.repo.findOne({ where: { id } });
    if (!submission) {
      throw new NotFoundException('No encontramos ese informe.');
    }

    const answers: Record<number, number> = {};
    for (const [key, value] of Object.entries(submission.answers)) {
      answers[Number(key)] = value;
    }
    // Para lectura: el enlace del correo tiene que seguir funcionando aunque
    // el cuestionario ya no se ofrezca.
    const assessment = await this.assessments.obtenerParaLectura(
      submission.assessmentKey,
    );

    return {
      id: submission.id,
      assessmentKey: assessment.key,
      nombreEmprendimiento: submission.nombreEmprendimiento,
      nombreContacto: submission.nombreContacto,
      createdAt: submission.createdAt,
      result: computeResult(assessment, answers, submission.norte),
    };
  }

  /** Valida, calcula el resultado, guarda el envío y devuelve la devolución. */
  async submit(dto: SubmitStressTestDto, key?: string) {
    const assessment = await this.assessments.obtener(key ?? dto.assessmentKey);

    if (!dto.consent) {
      throw new BadRequestException(
        'Se requiere el consentimiento para el tratamiento de los datos de contacto.',
      );
    }
    // Cada cuestionario decide qué datos previos pide y cuáles son
    // obligatorios. Los campos agregados desde el panel llegan en `datosExtra`,
    // así que se busca en los dos lugares.
    const valores = dto as unknown as Record<string, unknown>;
    const extra = dto.datosExtra ?? {};
    const valorDe = (key: string) =>
      String(valores[key] ?? extra[key] ?? '').trim();
    const faltantes = assessment.orgFields
      .filter((f) => !f.optional)
      .filter((f) => !valorDe(f.key))
      .map((f) => f.label);
    if (faltantes.length > 0) {
      throw new BadRequestException(
        `Faltan completar: ${faltantes.join(', ')}.`,
      );
    }

    if (!assessment.norteOptions.some((o) => o.key === dto.norte)) {
      throw new BadRequestException(
        `La opción de norte "${dto.norte}" no pertenece a esta autoevaluación.`,
      );
    }

    // Mapa questionId → valor, validando cobertura de todas las preguntas.
    const answers: Record<number, number> = {};
    for (const a of dto.answers) {
      answers[a.questionId] = a.value;
    }
    const expectedIds = allQuestions(assessment).map((q) => q.id);
    const missing = expectedIds.filter((id) => answers[id] === undefined);
    if (missing.length > 0) {
      throw new BadRequestException(
        `Faltan respuestas para las preguntas: ${missing.join(', ')}.`,
      );
    }
    const sobran = Object.keys(answers)
      .map(Number)
      .filter((id) => !expectedIds.includes(id));
    if (sobran.length > 0) {
      throw new BadRequestException(
        `Hay respuestas que no corresponden a esta autoevaluación: ${sobran.join(', ')}.`,
      );
    }

    // ── Preguntas de texto libre ──
    const enSeguimiento = !!dto.esSeguimiento && !!assessment.seguimiento?.activo;
    const abiertasDef = enSeguimiento
      ? (assessment.seguimiento?.preguntasAbiertas ?? [])
      : (assessment.preguntasAbiertas ?? []);
    const abiertasEnviadas = dto.respuestasAbiertas ?? {};
    const faltanAbiertas = abiertasDef
      .filter((q) => q.obligatoria)
      .filter((q) => !String(abiertasEnviadas[q.key] ?? '').trim())
      .map((q) => q.texto);
    if (faltanAbiertas.length > 0) {
      throw new BadRequestException(
        `Faltan responder: ${faltanAbiertas.join(', ')}.`,
      );
    }
    // Sólo se guarda lo que este cuestionario pregunta: una clave suelta en el
    // pedido no termina almacenada.
    const respuestasAbiertas: Record<string, string> = {};
    for (const q of abiertasDef) {
      const v = String(abiertasEnviadas[q.key] ?? '').trim();
      if (v) respuestasAbiertas[q.key] = v.slice(0, 4000);
    }

    // ── Preguntas retrospectivas (sólo en la segunda vuelta) ──
    const retrospectivas: Record<string, number> = {};
    if (enSeguimiento) {
      const enviadas = dto.retrospectivas ?? {};
      const puntos = assessment.seguimiento?.escala?.length ?? 5;
      const faltan: string[] = [];
      for (const p of assessment.pilares) {
        const v = Number(enviadas[p.key]);
        if (!Number.isInteger(v) || v < 1 || v > puntos) {
          faltan.push(p.name);
          continue;
        }
        retrospectivas[p.key] = v;
      }
      if (faltan.length > 0) {
        throw new BadRequestException(
          `Falta indicar cuánto cambió: ${faltan.join(', ')}.`,
        );
      }
    }

    const result = computeResult(assessment, answers, dto.norte);

    // Los campos sin columna propia se guardan juntos, y sólo los que este
    // cuestionario realmente pide: así una clave suelta en el pedido no
    // termina almacenada.
    const COLUMNAS_PROPIAS = new Set([
      'nombreEmprendimiento',
      'sector',
      'antiguedad',
      'tamanoEquipo',
    ]);
    const datosExtra: Record<string, string> = {};
    for (const f of assessment.orgFields) {
      if (COLUMNAS_PROPIAS.has(f.key)) continue;
      const valor = valorDe(f.key);
      if (valor) datosExtra[f.key] = valor;
    }

    const submission = this.repo.create({
      assessmentKey: assessment.key,
      // Un cuestionario puede no preguntar alguno de los cuatro originales:
      // la columna es NOT NULL, así que se guarda vacío en lugar de null.
      nombreEmprendimiento: dto.nombreEmprendimiento ?? '',
      sector: dto.sector ?? '',
      antiguedad: dto.antiguedad ?? '',
      tamanoEquipo: dto.tamanoEquipo ?? '',
      datosExtra,
      nombreContacto: dto.nombreContacto,
      email: dto.email,
      telefono: dto.telefono ?? null,
      consent: dto.consent,
      norte: dto.norte,
      answers: Object.fromEntries(
        Object.entries(answers).map(([k, v]) => [String(k), v]),
      ),
      respuestasAbiertas,
      retrospectivas,
      esSeguimiento: enSeguimiento,
      pilarScores: Object.fromEntries(
        result.pilares.map((p) => [p.key, p.score]),
      ),
      totalScore: result.total,
      globalLevel: result.global.level,
    });
    const saved = await this.repo.save(submission);

    await this.notify(saved, result, assessment);

    return { id: saved.id, result };
  }

  /**
   * Envía la devolución al participante y el aviso interno del lead.
   *
   * Se espera (await) a propósito: en Cloud Run la CPU se reduce casi a cero
   * cuando la respuesta ya salió, así que un envío "fire and forget" podría
   * no llegar a ejecutarse. EmailService nunca lanza: si el correo falla, se
   * loguea y el usuario recibe igual su resultado en pantalla.
   */
  private async notify(
    saved: StressTestSubmission,
    result: StressResult,
    assessment: Assessment,
  ): Promise<void> {
    const norteLabel =
      assessment.norteOptions.find((o) => o.key === saved.norte)?.label ??
      saved.norte;

    // El informe adjunto va en ambos correos. Si la generación falla, se
    // manda igual el correo sin adjunto: mejor eso que perder el aviso.
    let pdf: Buffer | undefined;
    try {
      pdf = await buildStressTestPdf({
        nombreEmprendimiento: saved.nombreEmprendimiento,
        nombreContacto: saved.nombreContacto,
        result,
        fecha: saved.createdAt,
      });
    } catch (err) {
      this.logger.error(
        `No se pudo generar el PDF de ${saved.id}: ${(err as Error).message}`,
      );
    }
    const sujeto = saved.nombreEmprendimiento?.trim() || saved.nombreContacto;
    const pdfName = `Informe X-Ray - ${sujeto}.pdf`.replace(
      /[\\/:*?"<>|]/g,
      '',
    );

    await Promise.all([
      this.email.sendStressTestResult({
        to: saved.email,
        submissionId: saved.id,
        nombreContacto: saved.nombreContacto,
        nombreEmprendimiento: saved.nombreEmprendimiento,
        result,
        pdf,
        pdfName,
      }),
      this.email.sendStressTestLead({
        submissionId: saved.id,
        nombreEmprendimiento: saved.nombreEmprendimiento,
        sector: saved.sector,
        antiguedad: saved.antiguedad,
        tamanoEquipo: saved.tamanoEquipo,
        nombreContacto: saved.nombreContacto,
        email: saved.email,
        telefono: saved.telefono,
        norteLabel,
        result,
        pdf,
        pdfName,
      }),
    ]);
  }
}
