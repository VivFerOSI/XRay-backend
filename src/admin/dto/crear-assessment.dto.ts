import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

/** Alta de un cuestionario: en blanco, o replicando uno que ya existe. */
export class CrearAssessmentDto {
  @IsString()
  @MinLength(3)
  @MaxLength(160)
  title: string;

  /** Key del cuestionario a copiar. Sin esto, se crea desde la plantilla. */
  @IsOptional()
  @IsString()
  @MaxLength(60)
  copiarDe?: string;
}

/** Publicar o esconder un cuestionario. */
export class EstadoAssessmentDto {
  @IsBoolean()
  activo: boolean;
}
