import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';

class EvaluadorAdminInput {
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  nombre: string;

  @IsEmail()
  @MaxLength(120)
  email: string;

  /**
   * Grupo al que pertenece. Obligatorio en los cuestionarios que definen
   * vínculos; eso lo valida el servicio de 360°, que conoce la definición.
   */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  vinculo?: string;
}

/**
 * Alta de una ronda desde el panel.
 *
 * Hasta ahora sólo podía iniciarla la propia persona evaluada desde su
 * informe. Esto permite que la evaluación la organice la empresa: se elige a
 * quién se va a evaluar —entre quienes ya completaron la autoevaluación, que
 * es la mitad que se compara— y se cargan sus evaluadores.
 */
export class Iniciar360Dto {
  /** Autoevaluación de la persona que va a ser evaluada. */
  @IsUUID()
  submissionId: string;

  @IsArray()
  @ArrayMinSize(1)
  // El tope real lo define el cuestionario; acá sólo se corta un abuso obvio.
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => EvaluadorAdminInput)
  evaluadores: EvaluadorAdminInput[];
}
