import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { StressTestSubmission } from '../stress-test/stress-test.entity';
import { AssessmentsService } from '../stress-test/assessments.service';
import { computeResult } from '../stress-test/scoring';
import { allQuestions, listoPara360 } from '../stress-test/types';
import { renderInvitacion360 } from '../email/templates/evaluacion360.template';
import { Evaluacion360 } from '../evaluacion360/evaluacion360.entity';
import { Evaluacion360Service } from '../evaluacion360/evaluacion360.service';
import { verifyPassword } from './password';

export interface FiltrosSubmissions {
  assessmentKey?: string;
  desde?: string;
  hasta?: string;
  pagina?: number;
  porPagina?: number;
}

export interface FiltrosRondas360 {
  assessmentKey?: string;
  estado?: string;
  pagina?: number;
  porPagina?: number;
}

@Injectable()
export class AdminService {
  private readonly logger = new Logger(AdminService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly jwt: JwtService,
    @InjectRepository(StressTestSubmission)
    private readonly submissions: Repository<StressTestSubmission>,
    @InjectRepository(Evaluacion360)
    private readonly rondas: Repository<Evaluacion360>,
    private readonly assessments: AssessmentsService,
    private readonly evaluacion360: Evaluacion360Service,
  ) {}

  /**
   * Valida las credenciales del panel y emite el token.
   *
   * El usuario y el hash de la contraseña viven en variables de entorno: hay
   * un solo administrador y agregar una tabla de usuarios para eso sería
   * sobredimensionado. Cuando haga falta más de uno, se migra.
   */
  async login(email: string, password: string): Promise<{ accessToken: string }> {
    const esperadoEmail = this.config.get<string>('ADMIN_EMAIL');
    const esperadoHash = this.config.get<string>('ADMIN_PASSWORD_HASH');

    if (!esperadoEmail || !esperadoHash) {
      this.logger.error(
        'Faltan ADMIN_EMAIL o ADMIN_PASSWORD_HASH: el panel queda inaccesible.',
      );
      throw new UnauthorizedException('El panel no está configurado.');
    }

    const emailOk = email.trim().toLowerCase() === esperadoEmail.toLowerCase();
    // Se verifica la contraseña aunque el email no coincida, para no revelar
    // por el tiempo de respuesta si el usuario existe.
    const passOk = await verifyPassword(password, esperadoHash);

    if (!emailOk || !passOk) {
      throw new UnauthorizedException('Usuario o contraseña incorrectos.');
    }
    return {
      accessToken: await this.jwt.signAsync({ sub: esperadoEmail, rol: 'admin' }),
    };
  }

  /** Envíos recibidos, del más reciente al más viejo. */
  async listarSubmissions(f: FiltrosSubmissions) {
    const pagina = Math.max(1, f.pagina ?? 1);
    const porPagina = Math.min(100, Math.max(1, f.porPagina ?? 20));

    const qb = this.submissions
      .createQueryBuilder('s')
      .orderBy('s.createdAt', 'DESC')
      .skip((pagina - 1) * porPagina)
      .take(porPagina);

    if (f.assessmentKey) {
      qb.andWhere('s.assessmentKey = :key', { key: f.assessmentKey });
    }
    if (f.desde) qb.andWhere('s.createdAt >= :desde', { desde: f.desde });
    if (f.hasta) qb.andWhere('s.createdAt <= :hasta', { hasta: f.hasta });

    const [filas, total] = await qb.getManyAndCount();
    return {
      total,
      pagina,
      porPagina,
      paginas: Math.ceil(total / porPagina),
      items: filas.map((s) => ({
        id: s.id,
        createdAt: s.createdAt,
        assessmentKey: s.assessmentKey,
        nombreContacto: s.nombreContacto,
        email: s.email,
        telefono: s.telefono,
        nombreEmprendimiento: s.nombreEmprendimiento,
        sector: s.sector,
        antiguedad: s.antiguedad,
        tamanoEquipo: s.tamanoEquipo,
        norte: s.norte,
        totalScore: s.totalScore,
        globalLevel: s.globalLevel,
        pilarScores: s.pilarScores,
      })),
    };
  }

  /**
   * Un envío con todo: datos de contacto, respuesta de cada afirmación y la
   * devolución que vio la persona.
   *
   * Incluye el historial de esa misma persona (por email), que es lo que
   * permite ver la evolución entre evaluaciones sucesivas.
   */
  async detalleSubmission(id: string) {
    const s = await this.submissions.findOne({ where: { id } });
    if (!s) throw new NotFoundException('No encontramos ese resultado.');

    // Para lectura: la ficha tiene que abrirse aunque el cuestionario se haya
    // escondido después de que esta persona lo respondiera.
    const assessment = await this.assessments.obtenerParaLectura(s.assessmentKey);

    const answers: Record<number, number> = {};
    for (const [k, v] of Object.entries(s.answers)) answers[Number(k)] = v;
    const result = computeResult(assessment, answers, s.norte);

    // Respuestas en el orden del cuestionario, con el texto de cada afirmación.
    const respuestas = assessment.pilares.flatMap((pilar) =>
      pilar.questions.map((q) => ({
        id: q.id,
        pilar: pilar.name,
        texto: q.text,
        valor: answers[q.id] ?? null,
        reverse: q.reverse ?? false,
      })),
    );

    const historial = await this.submissions.find({
      where: { email: s.email },
      order: { createdAt: 'DESC' },
      select: ['id', 'createdAt', 'assessmentKey', 'totalScore', 'globalLevel'],
    });

    // Para enlazar con el comparativo cuando esta persona invitó a su equipo.
    const tiene360 = (await this.rondas.count({ where: { submissionId: id } })) > 0;

    return {
      id: s.id,
      createdAt: s.createdAt,
      assessmentKey: s.assessmentKey,
      contacto: {
        nombre: s.nombreContacto,
        email: s.email,
        telefono: s.telefono,
      },
      organizacion: {
        nombre: s.nombreEmprendimiento,
        sector: s.sector,
        antiguedad: s.antiguedad,
        tamanoEquipo: s.tamanoEquipo,
      },
      // Los datos previos tal como los pidió **este** cuestionario, con la
      // etiqueta que tenían en pantalla. Incluye los campos agregados desde el
      // panel, que no tienen columna propia.
      datosPrevios: assessment.orgFields.map((f) => ({
        key: f.key,
        label: f.label,
        valor:
          (s as unknown as Record<string, string>)[f.key] ??
          s.datosExtra?.[f.key] ??
          '',
      })),
      norte: s.norte,
      norteLabel:
        assessment.norteOptions.find((o) => o.key === s.norte)?.label ?? s.norte,
      esSeguimiento: !!s.esSeguimiento,
      // El texto libre con su pregunta al lado: un valor suelto no se
      // entiende, y es lo que más le sirve a quien acompaña el proceso.
      abiertas: (s.esSeguimiento
        ? (assessment.seguimiento?.preguntasAbiertas ?? [])
        : (assessment.preguntasAbiertas ?? [])
      )
        .map((q) => ({
          key: q.key,
          pregunta: q.texto,
          respuesta: s.respuestasAbiertas?.[q.key] ?? '',
        }))
        .filter((x) => x.respuesta),
      // En la segunda vuelta, cuánto dice que cambió cada pilar.
      retrospectivas: s.esSeguimiento
        ? assessment.pilares
            .map((p) => {
              const valor = s.retrospectivas?.[p.key];
              const escala = assessment.seguimiento?.escala ?? [];
              return {
                key: p.key,
                pilar: p.name,
                valor: valor ?? null,
                label: escala.find((e) => e.value === valor)?.label ?? '',
              };
            })
            .filter((x) => x.valor != null)
        : [],
      escala: assessment.scale,
      respuestas,
      result,
      tiene360,
      historial: historial.map((h) => ({
        id: h.id,
        createdAt: h.createdAt,
        assessmentKey: h.assessmentKey,
        totalScore: h.totalScore,
        globalLevel: h.globalLevel,
        esActual: h.id === s.id,
      })),
    };
  }

  /**
   * La misma ficha que muestra el panel, en una planilla de una sola persona.
   *
   * La exportación general sirve para cruzar muchos casos; esta sirve para
   * mandarle a alguien lo que contestó, con el enunciado de cada afirmación al
   * lado del número. Va en vertical (campo y valor) porque se lee de arriba
   * abajo, no se filtra ni se ordena.
   */
  async exportarSubmissionCsv(id: string): Promise<{ csv: string; nombre: string }> {
    const d = await this.detalleSubmission(id);
    const definiciones = await this.assessments.listarParaAdmin();
    const cuestionario =
      definiciones.find((f) => f.key === d.assessmentKey)?.definition;

    const fecha = new Date(d.createdAt).toLocaleString('es-AR', {
      timeZone: 'America/Argentina/Buenos_Aires',
    });

    const filas: string[][] = [
      ['Cuestionario', cuestionario?.shortName || cuestionario?.title || d.assessmentKey],
      ['Fecha', fecha],
      [],
      ['Nombre', d.contacto.nombre],
      ['Email', d.contacto.email],
      ['Teléfono', d.contacto.telefono ?? ''],
      // Los datos previos salen del cuestionario, no de una lista fija: así
      // aparecen también los campos que se agregaron desde el panel.
      ...d.datosPrevios.map((p) => [p.label, p.valor]),
      ['Norte', d.norteLabel],
      [],
      ['Puntaje total', `${d.result.total} de ${d.result.maxTotal}`],
      ['Nivel', d.result.global?.title ?? ''],
      ['Perfil', d.result.global?.perfil ?? ''],
      [],
      ['Pilar', 'Puntaje', 'Máximo', 'Banda'],
      ...d.result.pilares.map((p) => {
        // El máximo depende de cuántas afirmaciones tenga ese pilar, que es
        // dato de la definición y no viaja en el resultado.
        const preguntas =
          cuestionario?.pilares.find((x) => x.key === p.key)?.questions.length ?? 0;
        return [p.name, String(p.score), String(preguntas * 5), p.bandTitle];
      }),
      [],
      ...(d.retrospectivas.length > 0
        ? ([
            ['Comparado con la medición anterior'],
            ['Pilar', 'Respuesta'],
            ...d.retrospectivas.map((r) => [r.pilar, r.label || String(r.valor)]),
            [],
          ] as string[][])
        : []),
      ...(d.abiertas.length > 0
        ? ([
            ['Respuestas abiertas'],
            ['Pregunta', 'Respuesta'],
            ...d.abiertas.map((a) => [a.pregunta, a.respuesta]),
            [],
          ] as string[][])
        : []),
      ['N°', 'Pilar', 'Afirmación', 'Respuesta', 'Escala'],
      ...d.respuestas.map((r) => [
        String(r.id),
        r.pilar,
        // Marcada para que quien lee la planilla entienda por qué un 1 puede
        // sumar 5 puntos en el resultado.
        r.reverse ? `${r.texto} (puntaje invertido)` : r.texto,
        r.valor == null ? 'sin responder' : String(r.valor),
        d.escala.find((e) => e.value === r.valor)?.label ?? '',
      ]),
    ];

    // BOM para que Excel en Windows reconozca el UTF-8 y no rompa los acentos.
    const csv =
      '﻿' + filas.map((f) => f.map(celdaCsv).join(';')).join('\r\n');

    // Nombre de archivo legible y sin caracteres que el sistema rechace.
    const persona = (d.contacto.nombre || 'resultado')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .toLowerCase();

    return {
      csv,
      nombre: `xray-${persona}-${new Date(d.createdAt).toISOString().slice(0, 10)}.csv`,
    };
  }

  /**
   * Borra un cuestionario, siempre que nadie lo haya respondido.
   *
   * Los envíos guardan sólo `assessment_key`: sin la definición no hay forma
   * de recalcular su puntaje ni de mostrar qué contestaron, así que un
   * cuestionario con historial se esconde, no se borra.
   */
  async eliminarAssessment(key: string): Promise<{ ok: true }> {
    const respuestas = await this.submissions.count({
      where: { assessmentKey: key },
    });
    if (respuestas > 0) {
      throw new BadRequestException(
        `No se puede borrar: ya tiene ${respuestas} ` +
          `${respuestas === 1 ? 'respuesta guardada' : 'respuestas guardadas'}. ` +
          'Escondelo en lugar de eliminarlo y deja de ofrecerse en el sitio, ' +
          'pero los resultados se conservan.',
      );
    }
    await this.assessments.eliminar(key);
    return { ok: true };
  }

  // ── Evaluaciones 360° ──

  /**
   * Arma una ronda desde el panel.
   *
   * Delega en el mismo servicio que usa el sitio, así que valida lo mismo:
   * que el cuestionario admita 360°, los topes por grupo, que no haya
   * direcciones repetidas y que no se invite a la propia persona evaluada.
   */
  async iniciarRonda360(
    submissionId: string,
    evaluadores: { nombre: string; email: string; vinculo?: string }[],
  ) {
    // 'empresa': la lista la arma quien coordina, no la persona evaluada, y
    // el correo a cada evaluador tiene que decir eso y no lo contrario.
    return this.evaluacion360.invitar(submissionId, evaluadores, 'empresa');
  }

  /**
   * Cómo está configurado el 360° en cada cuestionario.
   *
   * La pantalla de Evaluaciones 360° muestra rondas, que es lo que pasa; esto
   * es lo que está configurado, que es lo que se busca cuando se entra ahí a
   * cambiar algo. Lleva el estado de cada uno y cuántas rondas tiene, para no
   * tener que abrirlos de a uno.
   */
  async configuracion360() {
    const definiciones = await this.assessments.listarParaAdmin();
    const porKey = await this.rondas
      .createQueryBuilder('r')
      .select('r.assessmentKey', 'key')
      .addSelect('COUNT(*)', 'total')
      .groupBy('r.assessmentKey')
      .getRawMany<{ key: string; total: string }>();
    const rondasPorKey = new Map(porKey.map((r) => [r.key, Number(r.total)]));

    return definiciones.map((f) => {
      const a = f.definition;
      const preguntas = a.pilares.flatMap((p) => p.questions);
      const faltan = preguntas.filter((q) => !q.textoTercera?.trim()).length;
      const listo = listoPara360(a);
      return {
        key: a.key,
        nombre: a.shortName || a.title,
        activo: f.activo,
        habilitado: !!a.evaluacion360,
        listo: listo.ok,
        motivo: listo.motivo ?? null,
        afirmaciones: preguntas.length,
        faltan,
        grupos: (a.vinculos360 ?? []).map((v) => ({
          label: v.label,
          max: v.max,
          minimo: Math.max(2, v.minimo ?? 2),
        })),
        dias: a.dias360 ?? 7,
        maxEvaluadores: a.maxEvaluadores ?? 3,
        destinatario: a.destinatario360?.trim() || null,
        copiaAlEvaluado: !!a.copiaAlEvaluado360,
        rondas: rondasPorKey.get(a.key) ?? 0,
      };
    });
  }

  /**
   * A quiénes se puede evaluar desde el panel.
   *
   * Son las autoevaluaciones ya completadas cuyo cuestionario tiene el 360°
   * listo y que todavía no tienen ronda: la autoevaluación es la mitad que se
   * compara, así que sin ella no hay nada contra qué contrastar.
   */
  async candidatos360(q?: string) {
    const definiciones = await this.assessments.listarParaAdmin();
    // Sólo los cuestionarios que realmente pueden usarse en 360°.
    const habilitados = definiciones
      .filter((f) => listoPara360(f.definition).ok)
      .map((f) => f.key);
    if (habilitados.length === 0) return { items: [], cuestionarios: [] };

    const qb = this.submissions
      .createQueryBuilder('s')
      .where('s.assessmentKey IN (:...keys)', { keys: habilitados })
      .orderBy('s.createdAt', 'DESC')
      .limit(50);

    const texto = q?.trim();
    if (texto) {
      qb.andWhere(
        '(LOWER(s.nombreContacto) LIKE :q OR LOWER(s.email) LIKE :q)',
        { q: `%${texto.toLowerCase()}%` },
      );
    }
    const filas = await qb.getMany();

    // Las que ya tienen ronda no se ofrecen: hay una sola por autoevaluación.
    const conRonda = new Set(
      (
        await this.rondas.find({
          where: { submissionId: In(filas.map((f) => f.id)) },
          select: ['submissionId'],
        })
      ).map((r) => r.submissionId),
    );

    const nombrePorKey = new Map(
      definiciones.map((f) => [f.key, f.definition.shortName || f.definition.title]),
    );

    return {
      items: filas
        .filter((f) => !conRonda.has(f.id))
        .map((f) => ({
          submissionId: f.id,
          nombre: f.nombreContacto,
          email: f.email,
          organizacion: f.nombreEmprendimiento,
          createdAt: f.createdAt,
          assessmentKey: f.assessmentKey,
          assessmentNombre: nombrePorKey.get(f.assessmentKey) ?? f.assessmentKey,
        })),
      // Para que el panel pueda mostrar los grupos del cuestionario elegido.
      cuestionarios: definiciones
        .filter((f) => habilitados.includes(f.key))
        .map((f) => ({
          key: f.key,
          nombre: f.definition.shortName || f.definition.title,
          vinculos: (f.definition.vinculos360 ?? []).map((v) => ({
            key: v.key,
            label: v.label,
            ayuda: v.ayuda,
            max: v.max,
            minimo: Math.max(2, v.minimo ?? 2),
          })),
          maxEvaluadores: f.definition.maxEvaluadores ?? 3,
        })),
    };
  }

  /**
   * Qué recibe un evaluador: el formulario y el correo de invitación.
   *
   * Se arma con datos de ejemplo y no se guarda ni se envía nada. Es para
   * poder revisar lo que se está mandando sin pedirle a nadie que reenvíe su
   * invitación.
   */
  async vistaPrevia360(key: string) {
    const a = await this.assessments.obtenerParaLectura(key);
    const listo = listoPara360(a);

    const vence = new Date();
    vence.setDate(vence.getDate() + (a.dias360 ?? 7));

    const ejemplo = {
      nombreEvaluador: 'María González',
      nombreEvaluado: 'Juan Pérez',
      titulo: a.title,
      url: `${this.config.get<string>('PUBLIC_APP_URL') ?? ''}/evaluacion/ejemplo`,
      venceEl: vence,
      preguntas: allQuestions(a).length,
      textos: a.correoInvitacion360,
    };

    return {
      key: a.key,
      titulo: a.title,
      listo: listo.ok,
      motivo: listo.motivo ?? null,
      dias: a.dias360 ?? 7,
      venceEl: vence,
      vinculos: a.vinculos360 ?? [],
      destinatario: a.destinatario360?.trim() || null,
      copiaAlEvaluado: !!a.copiaAlEvaluado360,
      // El formulario tal como lo ve quien evalúa: las afirmaciones en
      // tercera persona, en el orden real.
      escala: a.scale,
      pilares: a.pilares.map((p) => ({
        key: p.key,
        name: p.name,
        questions: p.questions.map((q) => ({
          id: q.id,
          texto: q.textoTercera?.trim() || null,
          original: q.text,
        })),
      })),
      // Las dos versiones del correo, porque son dos textos distintos y hay
      // que poder revisar los dos: el que recibe quien evalúa cuando la ronda
      // la abre la propia persona, y el que recibe cuando la organiza la
      // empresa desde el panel.
      correoInvitacion: renderInvitacion360({
        ...ejemplo,
        origen: 'persona',
      }),
      correoInvitacionEmpresa: renderInvitacion360({
        ...ejemplo,
        origen: 'empresa',
      }),
      textosCorreo: a.correoInvitacion360 ?? null,
    };
  }

  /**
   * Rondas de 360° con su avance, de la más reciente a la más vieja.
   *
   * Se lista por ronda y no por autoevaluación porque lo que interesa seguir
   * acá es quién invitó, cuántos respondieron y cuánto falta para que venza.
   */
  async listarRondas360(f: FiltrosRondas360) {
    const pagina = Math.max(1, f.pagina ?? 1);
    const porPagina = Math.min(100, Math.max(1, f.porPagina ?? 20));

    const qb = this.rondas
      .createQueryBuilder('r')
      .leftJoinAndSelect('r.submission', 's')
      .leftJoinAndSelect('r.evaluadores', 'e')
      .orderBy('r.createdAt', 'DESC')
      .skip((pagina - 1) * porPagina)
      .take(porPagina);

    if (f.assessmentKey) {
      qb.andWhere('r.assessmentKey = :key', { key: f.assessmentKey });
    }
    if (f.estado) qb.andWhere('r.estado = :estado', { estado: f.estado });

    const [filas, total] = await qb.getManyAndCount();

    return {
      total,
      pagina,
      porPagina,
      paginas: Math.ceil(total / porPagina),
      items: filas.map((r) => ({
        submissionId: r.submissionId,
        createdAt: r.createdAt,
        assessmentKey: r.assessmentKey,
        estado: r.estado,
        venceEl: r.venceEl,
        informeEnviadoEl: r.informeEnviadoEl,
        invitados: r.evaluadores.length,
        respondieron: r.evaluadores.filter((e) => e.estado === 'respondido')
          .length,
        contacto: {
          nombre: r.submission?.nombreContacto ?? '',
          email: r.submission?.email ?? '',
        },
        nombreEmprendimiento: r.submission?.nombreEmprendimiento ?? '',
        totalScore: r.submission?.totalScore ?? null,
      })),
    };
  }

  /**
   * Comparativo de una ronda: la autoevaluación contra el promedio de los
   * evaluadores, pilar por pilar.
   *
   * Se identifica por `submissionId` y no por el id de la ronda porque hay una
   * sola ronda por autoevaluación, y así el panel enlaza el resultado con su
   * 360° usando el mismo id.
   *
   * Muestra quién respondió y quién no, pero **no las respuestas de cada
   * evaluador**: a los invitados se les promete que sólo se ve el promedio.
   */
  async detalleRonda360(submissionId: string) {
    const ronda = await this.rondas.findOne({
      where: { submissionId },
      relations: ['evaluadores', 'submission'],
    });
    if (!ronda) throw new NotFoundException('No hay evaluación 360° para este resultado.');

    const respondieron = ronda.evaluadores.filter(
      (e) => e.estado === 'respondido',
    ).length;

    const base = {
      submissionId: ronda.submissionId,
      assessmentKey: ronda.assessmentKey,
      createdAt: ronda.createdAt,
      estado: ronda.estado,
      venceEl: ronda.venceEl,
      informeEnviadoEl: ronda.informeEnviadoEl,
      contacto: {
        nombre: ronda.submission?.nombreContacto ?? '',
        email: ronda.submission?.email ?? '',
      },
      nombreEmprendimiento: ronda.submission?.nombreEmprendimiento ?? '',
      // Nombre, correo y avance de cada evaluador: es lo que hace falta para
      // seguir la ronda. Nunca sus respuestas ni su token.
      evaluadores: ronda.evaluadores.map((e) => ({
        nombre: e.nombre,
        email: e.email,
        vinculo: e.vinculo,
        estado: e.estado,
        respondioEl: e.respondioEl,
        recordatorios: e.recordatorios,
      })),
    };

    // Sin respuestas no hay nada que comparar: se devuelve la ronda igual, con
    // el comparativo en null, para que el panel muestre el avance.
    if (respondieron === 0) return { ...base, comparativo: null };

    const { comparativo } = await this.evaluacion360.comparativo(submissionId);
    return { ...base, comparativo };
  }

  /** Mismos datos que el listado, en CSV, sin paginar. */
  async exportarCsv(f: FiltrosSubmissions): Promise<string> {
    const qb = this.submissions
      .createQueryBuilder('s')
      .orderBy('s.createdAt', 'DESC');
    if (f.assessmentKey) {
      qb.andWhere('s.assessmentKey = :key', { key: f.assessmentKey });
    }
    if (f.desde) qb.andWhere('s.createdAt >= :desde', { desde: f.desde });
    if (f.hasta) qb.andWhere('s.createdAt <= :hasta', { hasta: f.hasta });
    const filas = await qb.getMany();

    // La planilla la abre una persona, no un programa: donde la base guarda
    // "lider" o "aceleracion" hay que escribir el nombre del cuestionario y el
    // norte tal como se leen en el sitio.
    const definiciones = (await this.assessments.listarParaAdmin()).map(
      (f) => f.definition,
    );
    const nombrePorKey = new Map(
      definiciones.map((a) => [a.key, a.shortName || a.title]),
    );
    const nortePorKey = new Map(
      definiciones.flatMap((a) =>
        a.norteOptions.map((o): [string, string] => [
          `${a.key}:${o.key}`,
          // Las etiquetas son párrafos enteros; alcanza con el nombre, que es
          // lo que va antes de los dos puntos.
          o.label.split(':')[0].trim(),
        ]),
      ),
    );

    // Los pilares varían según el cuestionario: se arma la cabecera con la
    // unión de todos los que aparezcan en el resultado.
    const pilares = [
      ...new Set(filas.flatMap((s) => Object.keys(s.pilarScores ?? {}))),
    ];

    // Lo mismo con los datos previos agregados desde el panel: cada uno suma
    // su propia columna, con la etiqueta que tenga en el cuestionario.
    const extras = [
      ...new Set(filas.flatMap((s) => Object.keys(s.datosExtra ?? {}))),
    ];
    const etiquetaExtra = new Map(
      definiciones.flatMap((a) =>
        a.orgFields.map((f): [string, string] => [f.key, f.label]),
      ),
    );

    // Lo mismo con las preguntas abiertas: cada una suma su columna, con el
    // enunciado como encabezado. Es lo que más sirve al leer la planilla.
    const abiertas = [
      ...new Set(filas.flatMap((s) => Object.keys(s.respuestasAbiertas ?? {}))),
    ];
    const etiquetaAbierta = new Map(
      definiciones.flatMap((a) =>
        [...(a.preguntasAbiertas ?? []), ...(a.seguimiento?.preguntasAbiertas ?? [])].map(
          (q): [string, string] => [q.key, q.texto],
        ),
      ),
    );

    const cabecera = [
      'Fecha',
      'Cuestionario',
      'Nombre',
      'Email',
      'Teléfono',
      'Organización',
      'Sector',
      'Antigüedad',
      'Equipo',
      'Norte',
      ...extras.map((k) => etiquetaExtra.get(k) ?? k),
      'Medición',
      'Puntaje',
      'Nivel',
      ...pilares,
      ...abiertas.map((k) => etiquetaAbierta.get(k) ?? k),
    ];

    const lineas = filas.map((s) =>
      [
        new Date(s.createdAt).toLocaleString('es-AR', {
          timeZone: 'America/Argentina/Buenos_Aires',
        }),
        nombrePorKey.get(s.assessmentKey) ?? s.assessmentKey,
        s.nombreContacto,
        s.email,
        s.telefono ?? '',
        s.nombreEmprendimiento,
        s.sector,
        s.antiguedad,
        s.tamanoEquipo,
        nortePorKey.get(`${s.assessmentKey}:${s.norte}`) ?? s.norte,
        ...extras.map((k) => s.datosExtra?.[k] ?? ''),
        s.esSeguimiento ? 'Seguimiento' : 'Primera',
        s.totalScore,
        s.globalLevel,
        ...pilares.map((p) => s.pilarScores?.[p] ?? ''),
        ...abiertas.map((k) => s.respuestasAbiertas?.[k] ?? ''),
      ].map(celdaCsv),
    );

    // BOM para que Excel en Windows reconozca el UTF-8 y no rompa los acentos.
    return (
      '﻿' + [cabecera.map(celdaCsv), ...lineas].map((l) => l.join(';')).join('\r\n')
    );
  }
}

/** Escapa una celda: separador, comillas y saltos de línea. */
function celdaCsv(valor: unknown): string {
  const texto = String(valor ?? '');
  return /[";\r\n]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
}
