import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class StressAnswerInput {
  @IsInt()
  @Min(1)
  questionId: number;

  @IsInt()
  @Min(1)
  @Max(5)
  value: number;
}

export class SubmitStressTestDto {
  /**
   * Cuestionario al que responde este envío. Opcional: si no viene, se toma
   * el de la URL y, en su defecto, el cuestionario por defecto.
   */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  assessmentKey?: string;

  // ── Datos previos ──
  /**
   * Los datos de organización se validan en el servicio contra los
   * `orgFields` del cuestionario: cuál es obligatorio depende de cada uno
   * (en el de líderes, el nombre de la organización es opcional).
   *
   * Todos son opcionales acá **a propósito**: los campos previos se editan
   * desde el panel, así que un cuestionario puede no preguntar ninguno de los
   * cuatro. Que falten o sobren lo decide el cuestionario, no el DTO.
   */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  nombreEmprendimiento?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  sector?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  antiguedad?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  tamanoEquipo?: string;

  /**
   * Campos previos agregados desde el panel, que no tienen columna propia:
   * `{ "rangoEtario": "+40" }`. Las claves desconocidas para el cuestionario
   * se descartan en el servicio.
   */
  @IsOptional()
  @IsObject()
  datosExtra?: Record<string, string>;

  // ── Contacto (lead) ──
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  nombreContacto: string;

  @IsEmail()
  @MaxLength(120)
  email: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  telefono?: string;

  @IsBoolean()
  consent: boolean;

  // ── Respuestas ──
  @IsString()
  @IsNotEmpty()
  norte: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => StressAnswerInput)
  answers: StressAnswerInput[];

  /**
   * Lo escrito en las preguntas de texto libre, por `key` de pregunta.
   * Cuáles corresponden y cuáles son obligatorias lo valida el servicio,
   * que es el que conoce el cuestionario.
   */
  @IsOptional()
  @IsObject()
  respuestasAbiertas?: Record<string, string>;

  /**
   * En la segunda vuelta, cuánto cambió cada pilar: { "resiliencia": 4 }.
   * De 1 (mucho peor) a 5 (mucho mejor).
   */
  @IsOptional()
  @IsObject()
  retrospectivas?: Record<string, number>;

  /** Si este envío es una segunda medición. */
  @IsOptional()
  @IsBoolean()
  esSeguimiento?: boolean;
}
