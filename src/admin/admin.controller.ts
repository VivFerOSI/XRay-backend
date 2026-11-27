import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { Throttle } from '@nestjs/throttler';
import { AdminService } from './admin.service';
import { AdminAuthGuard } from './admin-auth.guard';
import { PanelHabilitadoGuard } from './panel-habilitado.guard';
import { LoginDto } from './dto/login.dto';
import { CrearAssessmentDto, EstadoAssessmentDto } from './dto/crear-assessment.dto';
import { Iniciar360Dto } from './dto/iniciar-360.dto';
import { AssessmentsService } from '../stress-test/assessments.service';
import type { Assessment } from '../stress-test/types';

@UseGuards(PanelHabilitadoGuard)
@Controller('admin')
export class AdminController {
  constructor(
    private readonly admin: AdminService,
    private readonly assessments: AssessmentsService,
  ) {}

  /** Límite bajo: es la puerta de entrada y conviene desalentar la fuerza bruta. */
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('login')
  login(@Body() dto: LoginDto) {
    return this.admin.login(dto.email, dto.password);
  }

  // ── Cuestionarios ──

  @UseGuards(AdminAuthGuard)
  @Get('assessments')
  async listarAssessments() {
    const filas = await this.assessments.listarParaAdmin();
    return filas.map((f) => ({
      key: f.key,
      title: f.definition.title,
      shortName: f.definition.shortName,
      activo: f.activo,
      orden: f.orden,
      updatedAt: f.updatedAt,
      pilares: f.definition.pilares.length,
      preguntas: f.definition.pilares.reduce(
        (n, p) => n + p.questions.length,
        0,
      ),
    }));
  }

  @UseGuards(AdminAuthGuard)
  @Post('assessments')
  async crearAssessment(@Body() dto: CrearAssessmentDto) {
    const creado = await this.assessments.crear(dto.title, dto.copiarDe);
    return { key: creado.key, title: creado.definition.title };
  }

  /**
   * Nuevo orden del listado. Declarado antes de `:key` para que Nest no lo
   * tome como el nombre de un cuestionario.
   */
  @UseGuards(AdminAuthGuard)
  @Put('assessments/orden')
  async reordenarAssessments(@Body() body: { keys: string[] }) {
    await this.assessments.reordenar(body?.keys ?? []);
    return { ok: true };
  }

  @UseGuards(AdminAuthGuard)
  @Get('assessments/:key')
  async obtenerAssessment(@Param('key') key: string) {
    // Para editar, no para servir: incluye los que todavía no se publicaron.
    return this.assessments.obtenerParaLectura(key);
  }

  @UseGuards(AdminAuthGuard)
  @Put('assessments/:key')
  async guardarAssessment(
    @Param('key') key: string,
    @Body() definition: Assessment,
  ) {
    const guardado = await this.assessments.guardar(key, definition);
    return { key: guardado.key, updatedAt: guardado.updatedAt };
  }

  @UseGuards(AdminAuthGuard)
  @Patch('assessments/:key/estado')
  async cambiarEstadoAssessment(
    @Param('key') key: string,
    @Body() dto: EstadoAssessmentDto,
  ) {
    const guardado = await this.assessments.cambiarEstado(key, dto.activo);
    return { key: guardado.key, activo: guardado.activo };
  }

  @UseGuards(AdminAuthGuard)
  @Delete('assessments/:key')
  async eliminarAssessment(@Param('key') key: string) {
    return this.admin.eliminarAssessment(key);
  }

  // ── Resultados ──

  @UseGuards(AdminAuthGuard)
  @Get('submissions')
  listarSubmissions(
    @Query('assessmentKey') assessmentKey?: string,
    @Query('desde') desde?: string,
    @Query('hasta') hasta?: string,
    @Query('pagina') pagina?: string,
    @Query('porPagina') porPagina?: string,
  ) {
    return this.admin.listarSubmissions({
      assessmentKey,
      desde,
      hasta,
      pagina: pagina ? Number(pagina) : undefined,
      porPagina: porPagina ? Number(porPagina) : undefined,
    });
  }

  @UseGuards(AdminAuthGuard)
  @Get('submissions/export.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="xray-resultados.csv"')
  exportar(
    @Query('assessmentKey') assessmentKey?: string,
    @Query('desde') desde?: string,
    @Query('hasta') hasta?: string,
  ) {
    return this.admin.exportarCsv({ assessmentKey, desde, hasta });
  }

  /**
   * Detalle de un envío. Declarado después de `export.csv`: Nest resuelve las
   * rutas en orden y `:id` se tragaría esa ruta estática.
   */
  @UseGuards(AdminAuthGuard)
  @Get('submissions/:id')
  detalleSubmission(@Param('id', ParseUUIDPipe) id: string) {
    return this.admin.detalleSubmission(id);
  }

  /**
   * La planilla de una sola persona.
   *
   * El nombre del archivo sale del contenido, así que la cabecera se arma acá
   * y no con un decorador fijo como en la exportación general.
   */
  @UseGuards(AdminAuthGuard)
  @Get('submissions/:id/export.csv')
  async exportarSubmission(
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { csv, nombre } = await this.admin.exportarSubmissionCsv(id);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${nombre}"`);
    return csv;
  }

  // ── Evaluaciones 360° ──

  @UseGuards(AdminAuthGuard)
  @Get('evaluaciones-360')
  listarRondas360(
    @Query('assessmentKey') assessmentKey?: string,
    @Query('estado') estado?: string,
    @Query('pagina') pagina?: string,
    @Query('porPagina') porPagina?: string,
  ) {
    return this.admin.listarRondas360({
      assessmentKey,
      estado,
      pagina: pagina ? Number(pagina) : undefined,
      porPagina: porPagina ? Number(porPagina) : undefined,
    });
  }

  /**
   * Arma una ronda desde el panel, en lugar de esperar a que la inicie la
   * persona evaluada desde su informe.
   *
   * Declarado antes de `:submissionId` no haría falta por ser POST, pero se
   * deja junto al resto de las rutas de alta por claridad.
   */
  @UseGuards(AdminAuthGuard)
  @Post('evaluaciones-360')
  iniciarRonda360(@Body() dto: Iniciar360Dto) {
    return this.admin.iniciarRonda360(dto.submissionId, dto.evaluadores);
  }

  /** Cómo está configurado el 360° en cada cuestionario. */
  @UseGuards(AdminAuthGuard)
  @Get('evaluaciones-360/configuracion')
  configuracion360() {
    return this.admin.configuracion360();
  }

  /**
   * Quiénes pueden ser evaluados: autoevaluaciones cuyo cuestionario admite
   * 360° y que todavía no tienen ronda.
   */
  @UseGuards(AdminAuthGuard)
  @Get('evaluaciones-360/candidatos')
  candidatos360(@Query('q') q?: string) {
    return this.admin.candidatos360(q);
  }

  /** El id es el de la autoevaluación: hay una sola ronda por cada una. */
  @UseGuards(AdminAuthGuard)
  @Get('evaluaciones-360/:submissionId')
  detalleRonda360(@Param('submissionId', ParseUUIDPipe) submissionId: string) {
    return this.admin.detalleRonda360(submissionId);
  }

  /**
   * El formulario y el correo que recibe un evaluador, con datos de ejemplo.
   *
   * Sirve para saber qué se está mandando sin tener que pedirle a alguien que
   * reenvíe su invitación.
   */
  @UseGuards(AdminAuthGuard)
  @Get('assessments/:key/vista-previa-360')
  vistaPrevia360(@Param('key') key: string) {
    return this.admin.vistaPrevia360(key);
  }
}
