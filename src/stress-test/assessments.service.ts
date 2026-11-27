import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AssessmentDefinition } from './assessment-definition.entity';
import type { Assessment } from './types';
import { SEMILLAS } from './definitions';
import { validarYNormalizar } from './assessment-validacion';
import { duplicar, plantillaNueva } from './plantilla-nueva';

/**
 * Provee las definiciones de los cuestionarios.
 *
 * Son la base de todo lo que sirve el módulo, se leen en cada request y
 * cambian muy de vez en cuando (solo cuando alguien las edita en el panel),
 * así que se mantienen en memoria y el cache se invalida al guardar.
 */
@Injectable()
export class AssessmentsService implements OnModuleInit {
  private readonly logger = new Logger(AssessmentsService.name);
  private cache: Assessment[] | null = null;

  constructor(
    @InjectRepository(AssessmentDefinition)
    private readonly repo: Repository<AssessmentDefinition>,
  ) {}

  /** Siembra la tabla la primera vez con las definiciones del código. */
  async onModuleInit(): Promise<void> {
    try {
      for (const [i, semilla] of SEMILLAS.entries()) {
        const existe = await this.repo.findOne({ where: { key: semilla.key } });
        if (!existe) {
          await this.repo.save(
            this.repo.create({
              key: semilla.key,
              definition: semilla,
              // Un cuestionario puede nacer escondido para publicarlo después
              // sin volver a desplegar: alcanza con activarlo en el panel.
              activo: semilla.activo ?? true,
              orden: i,
            }),
          );
          this.logger.log(`Cuestionario "${semilla.key}" sembrado en la base.`);
        }
      }
    } catch (err) {
      // Si la tabla todavía no existe (falta la migración), no se tumba el
      // arranque: las definiciones del código siguen sirviendo de respaldo.
      this.logger.error(
        `No se pudo sembrar los cuestionarios: ${(err as Error).message}`,
      );
    }
  }

  private async cargar(): Promise<Assessment[]> {
    if (this.cache) return this.cache;
    try {
      const filas = await this.repo.find({ order: { orden: 'ASC' } });
      if (filas.length > 0) {
        this.cache = filas.filter((f) => f.activo).map((f) => f.definition);
        return this.cache;
      }
    } catch (err) {
      this.logger.error(
        `Error leyendo los cuestionarios, se usan los del código: ${(err as Error).message}`,
      );
    }
    // Respaldo: las definiciones versionadas en el código.
    return SEMILLAS;
  }

  invalidarCache(): void {
    this.cache = null;
  }

  async listar(): Promise<Assessment[]> {
    return this.cargar();
  }

  /** Cuestionario por defecto: el que responden las rutas sin `:key`. */
  async porDefecto(): Promise<Assessment> {
    const todos = await this.cargar();
    return todos[0];
  }

  async obtener(key?: string): Promise<Assessment> {
    if (!key) return this.porDefecto();
    const encontrado = (await this.cargar()).find((a) => a.key === key);
    if (!encontrado) {
      throw new NotFoundException(`No existe la autoevaluación "${key}".`);
    }
    return encontrado;
  }

  // ── Administración ──

  /** Todas las definiciones, incluidas las inactivas. */
  async listarParaAdmin(): Promise<AssessmentDefinition[]> {
    return this.repo.find({ order: { orden: 'ASC' } });
  }

  /**
   * Una definición **esté publicada o no**.
   *
   * `obtener()` decide si algo se puede ofrecer o empezar, y por eso filtra
   * las escondidas. Pero esconder un cuestionario significa "dejá de ofrecerlo",
   * no "borrá lo que ya pasó": los informes emitidos se siguen leyendo por su
   * enlace, las rondas 360° en curso se siguen respondiendo y el panel tiene
   * que poder abrir las fichas de quienes lo respondieron. Todo eso pasa por
   * acá.
   *
   * También es la que usa el editor, porque un cuestionario nuevo nace
   * escondido y habría que poder abrirlo para escribirlo.
   */
  async obtenerParaLectura(key: string): Promise<Assessment> {
    try {
      const fila = await this.repo.findOne({ where: { key } });
      if (fila) return fila.definition;
    } catch (err) {
      this.logger.error(
        `Error leyendo el cuestionario "${key}", se usa el del código: ${(err as Error).message}`,
      );
    }
    // Respaldo: las definiciones versionadas en el código.
    const semilla = SEMILLAS.find((a) => a.key === key);
    if (!semilla) {
      throw new NotFoundException(`No existe la autoevaluación "${key}".`);
    }
    return semilla;
  }

  /**
   * Da de alta un cuestionario, en blanco o copiando a otro.
   *
   * La key sale del título y se desambigua con un sufijo si ya está tomada:
   * dos cuestionarios con el mismo nombre son perfectamente razonables, pero
   * la key es la clave primaria y la que viaja en la URL.
   */
  async crear(title: string, copiarDe?: string): Promise<AssessmentDefinition> {
    if (!title?.trim()) {
      throw new BadRequestException('El cuestionario necesita un título.');
    }
    const base = copiarDe
      ? duplicar(await this.obtenerParaLectura(copiarDe), title.trim())
      : plantillaNueva(title.trim());

    base.key = await this.keyLibre(base.key);

    const ultimo = await this.repo.find({ order: { orden: 'DESC' }, take: 1 });
    const guardado = await this.repo.save(
      this.repo.create({
        key: base.key,
        definition: validarYNormalizar(base),
        // Nace escondido aunque se copie de uno publicado: nadie quiere una
        // réplica a medio editar ofreciéndose en el sitio.
        activo: false,
        orden: (ultimo[0]?.orden ?? -1) + 1,
      }),
    );
    this.invalidarCache();
    this.logger.log(`Cuestionario "${base.key}" creado desde el panel.`);
    return guardado;
  }

  /** La key pedida, o la misma con un sufijo numérico si ya existe. */
  private async keyLibre(deseada: string): Promise<string> {
    let candidata = deseada;
    for (let n = 2; await this.repo.findOne({ where: { key: candidata } }); n++) {
      candidata = `${deseada}-${n}`;
    }
    return candidata;
  }

  /**
   * Borra un cuestionario.
   *
   * Quien llama tiene que haber comprobado que no tenga respuestas: los
   * envíos guardan `assessment_key` y sin la definición no hay forma de
   * recalcular su puntaje ni de mostrar qué contestaron.
   */
  async eliminar(key: string): Promise<void> {
    const fila = await this.repo.findOne({ where: { key } });
    if (!fila) {
      throw new NotFoundException(`No existe la autoevaluación "${key}".`);
    }
    const total = await this.repo.count();
    if (total <= 1) {
      throw new BadRequestException(
        'Es el único cuestionario que queda: el sitio necesita al menos uno.',
      );
    }
    await this.repo.delete({ key });
    this.invalidarCache();
    this.logger.log(`Cuestionario "${key}" eliminado desde el panel.`);
  }

  /** Publica o esconde un cuestionario sin tocar su contenido. */
  async cambiarEstado(key: string, activo: boolean): Promise<AssessmentDefinition> {
    const fila = await this.repo.findOne({ where: { key } });
    if (!fila) {
      throw new NotFoundException(`No existe la autoevaluación "${key}".`);
    }
    if (!activo) {
      const activos = await this.repo.count({ where: { activo: true } });
      if (activos <= 1 && fila.activo) {
        throw new BadRequestException(
          'Es el único cuestionario publicado: si lo escondés, el sitio queda sin ninguno.',
        );
      }
    }
    fila.activo = activo;
    const guardado = await this.repo.save(fila);
    this.invalidarCache();
    return guardado;
  }

  /** Reordena el listado según la secuencia de keys recibida. */
  async reordenar(keys: string[]): Promise<void> {
    const filas = await this.repo.find();
    const conocidas = new Set(filas.map((f) => f.key));
    if (keys.length !== filas.length || keys.some((k) => !conocidas.has(k))) {
      throw new BadRequestException(
        'El orden recibido no coincide con los cuestionarios existentes.',
      );
    }
    for (const [i, key] of keys.entries()) {
      await this.repo.update({ key }, { orden: i });
    }
    this.invalidarCache();
  }

  async guardar(key: string, definition: Assessment): Promise<AssessmentDefinition> {
    const fila = await this.repo.findOne({ where: { key } });
    if (!fila) {
      throw new NotFoundException(`No existe la autoevaluación "${key}".`);
    }
    // La key no se cambia por acá: los envíos guardados la referencian.
    // `validarYNormalizar` renumera las preguntas y comprueba que las bandas
    // sigan cubriendo todo el rango de puntajes posible.
    fila.definition = validarYNormalizar({ ...definition, key });
    const guardado = await this.repo.save(fila);
    this.invalidarCache();
    return guardado;
  }
}
