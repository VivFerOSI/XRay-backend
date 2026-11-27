import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type { GlobalLevel } from './types';

/**
 * Cada envío del Stress Test: datos del emprendimiento, contacto (lead),
 * respuestas y resultado calculado. Es la base de leads del embudo.
 */
@Entity('stress_test_submissions')
export class StressTestSubmission {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @CreateDateColumn()
  createdAt: Date;

  /**
   * Cuestionario al que pertenece el envío ('emprendimiento', 'lider', ...).
   * Los envíos anteriores al motor multicuestionario son de 'emprendimiento',
   * de ahí el default.
   */
  @Column({ default: 'emprendimiento' })
  assessmentKey: string;

  // ── Datos del emprendimiento ──
  @Column()
  nombreEmprendimiento: string;

  @Column()
  sector: string;

  @Column()
  antiguedad: string;

  @Column()
  tamanoEquipo: string;

  // ── Contacto (lead) ──
  @Column()
  nombreContacto: string;

  @Column()
  email: string;

  @Column({ type: 'varchar', nullable: true })
  telefono: string | null;

  /** Consentimiento para el tratamiento de datos de contacto. */
  @Column({ default: false })
  consent: boolean;

  // ── Respuestas y resultado ──
  /** Norte de liderazgo elegido ('aceleracion' | 'estructura'). */
  @Column()
  norte: string;

  /**
   * Datos previos que no tienen columna propia: { "rangoEtario": "+40", ... }
   *
   * Las cuatro columnas de arriba son las de los cuestionarios originales. Como
   * los campos de segmentación se editan desde el panel, cualquiera que agreguen
   * después cae acá, con la `key` que le hayan puesto al campo.
   */
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  datosExtra: Record<string, string>;

  /** Respuestas Likert por pregunta: { "1": 5, "2": 3, ... } */
  @Column({ type: 'jsonb' })
  answers: Record<string, number>;

  /**
   * Lo que escribió en las preguntas de texto libre, por `key` de pregunta.
   *
   * No puntúa ni se compara: es lo que le sirve a quien acompaña después.
   */
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  respuestasAbiertas: Record<string, string>;

  /**
   * En la segunda vuelta, cuánto cambió cada pilar respecto de la medición
   * anterior, por key de pilar: { "resiliencia": 4 }. De 1 (mucho peor) a 5
   * (mucho mejor).
   */
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  retrospectivas: Record<string, number>;

  /**
   * Si este envío es una segunda medición, posterior al acompañamiento.
   *
   * Sin esto los dos envíos de la misma persona serían indistinguibles, y el
   * historial no podría separar el antes del después.
   */
  @Column({ default: false })
  esSeguimiento: boolean;

  /** Puntaje por pilar: { "resiliencia": 22, ... } */
  @Column({ type: 'jsonb' })
  pilarScores: Record<string, number>;

  @Column({ type: 'int' })
  totalScore: number;

  @Column()
  globalLevel: GlobalLevel;
}
