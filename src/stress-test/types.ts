/**
 * Tipos del motor de autoevaluaciones.
 *
 * Cada cuestionario es un `Assessment`: mismo mecanismo (Likert, pilares,
 * bandas por pilar, bandas globales, "norte"), distinto contenido. Agregar uno
 * nuevo es escribir un archivo en `definitions/` y registrarlo en `registry.ts`.
 */

export interface ScalePoint {
  value: number;
  label: string;
}

export interface Question {
  id: number;
  text: string;
  /**
   * La misma afirmación referida a otra persona, para la evaluación 360°.
   * Si falta, el cuestionario de terceros no se puede abrir: el texto en
   * primera persona ("puedo desconectarme…") no tiene sentido ahí.
   */
  textoTercera?: string;
  /** Si es true, el puntaje se invierte (5→1, 4→2, 3→3, 2→4, 1→5). */
  reverse?: boolean;
}

export interface Band {
  min: number;
  max: number;
  title: string;
  /** Devolución como párrafo. Excluyente con `bullets`. */
  text?: string;
  /** Devolución como lista de afirmaciones. Excluyente con `text`. */
  bullets?: string[];
}

export interface Pilar {
  key: string;
  name: string;
  questions: Question[];
  bands: Band[];
}

export type GlobalLevel = 'alto' | 'medio' | 'bajo' | 'muyBajo';

export interface GlobalBand {
  level: GlobalLevel;
  min: number;
  max: number;
  title: string;
  perfil: string;
  text: string;
  /** Párrafo de "llamada a la acción" según el nivel global. */
  closing: string;
}

export interface NorteOption {
  key: string;
  label: string;
  /**
   * Cierre fijo según el norte elegido. Los cuestionarios que cruzan norte
   * con nivel (ver `cruces`) no lo usan.
   */
  closing?: string;
}

/**
 * Cierre que depende del norte **y** del nivel alcanzado. Lo usa el
 * cuestionario de líderes, cuya devolución final combina ambas cosas.
 */
export interface Cruce {
  norteKey: string;
  level: GlobalLevel;
  /** Título de la lectura, ej. "Tracción y escalado de impacto". */
  lectura: string;
  diagnostico: string;
  primerPaso: string;
}

export interface OrgField {
  key: string;
  label: string;
  placeholder: string;
  /** Si es true, se puede enviar vacío. */
  optional?: boolean;
  /** Si viene, el campo se muestra como desplegable. */
  options?: string[];
}

/**
 * Una pregunta de texto libre.
 *
 * No puntúa ni se compara con nada: es lo que después le sirve a quien
 * acompaña el proceso, y lo que más dice sobre el caso concreto.
 */
export interface PreguntaAbierta {
  key: string;
  texto: string;
  /** Aclaración debajo del campo. */
  ayuda?: string;
  obligatoria?: boolean;
}

/** La invitación a sumar la mirada de otros, al pie del informe. */
export interface Invitacion360Textos {
  titulo?: string;
  texto?: string;
}

/** Quién armó la ronda de 360°. */
export type OrigenRonda = 'persona' | 'empresa';

/** Lo que se le dice a quien recibe la invitación a evaluar. */
export interface TextoInvitacion {
  /** Asunto del correo. */
  asunto?: string;
  /** Primer párrafo: quién convoca y para qué. */
  presentacion?: string;
  /** Segundo párrafo: qué protege a quien responde. */
  anonimato?: string;
}

/**
 * Qué dice el correo que recibe quien va a evaluar a otra persona.
 *
 * Hay dos versiones porque cambia quién convoca, y eso cambia lo que teme
 * quien lo recibe. Si la ronda la inicia la propia persona evaluada, decir
 * que te eligió es un gesto de confianza y conviene nombrarlo. Si la organiza
 * la empresa, ese mismo texto hace daño: quien responde cree que lo eligió su
 * jefe, y de ahí salen las dos reacciones que arruinan un 360° — "va a darse
 * cuenta de que fui yo" y "tengo que contestar lo que quiere leer".
 *
 * En los textos se puede escribir {evaluado} por el nombre de la persona
 * evaluada y {cuestionario} por el título del diagnóstico.
 */
export interface CorreoInvitacion360 {
  /** Cuando la ronda la inicia la persona evaluada desde su informe. */
  porPersona?: TextoInvitacion;
  /** Cuando la organiza la empresa desde el panel. */
  porEmpresa?: TextoInvitacion;
}

/**
 * El cierre del informe: la invitación a conversar.
 *
 * El texto se arma con tres partes, para que se sienta dirigido a esa persona
 * y no a cualquiera: el **tono** lo da el nivel global alcanzado, el **tema**
 * lo da el pilar de foco, y después viene un paso concreto y de bajo
 * compromiso. Recién ahí el botón.
 *
 * Sin `agendaUrl` no se muestra nada: un bloque de cierre sin a dónde ir sería
 * peor que no tenerlo.
 */
export interface CierreInforme {
  /** Enlace de la agenda (Calendly, Google Calendar, el que usen). */
  agendaUrl?: string;
  textoBoton?: string;
  /** Frase según el nivel global: el tono. */
  porNivel?: { level: GlobalLevel; texto: string }[];
  /** Frase según el pilar de foco: el tema. */
  porFoco?: { pilarKey: string; texto: string }[];
  /** El paso concreto que se propone. */
  pasoConcreto?: string;
  /** Segundo enlace, para llevar la conversación a la organización. */
  enlaceSecundario?: { texto: string; url: string };
}

/**
 * La segunda vuelta del cuestionario, después del acompañamiento.
 *
 * Quien ya trabajó sobre su resultado suele volverse más exigente consigo
 * mismo, así que su puntaje puede no subir aunque haya mejorado. Las preguntas
 * retrospectivas preguntan el cambio directamente, y son la protección contra
 * ese sesgo: si los puntajes no suben pero acá dice "mejor", igual se ve el
 * avance.
 */
export interface Seguimiento {
  activo?: boolean;
  /** Texto que explica que es una segunda medición. */
  intro?: string;
  /**
   * La pregunta que se hace por cada pilar. `{pilar}` se reemplaza por su
   * nombre: "Comparado con hace 3 meses, en {pilar} el equipo está…".
   */
  preguntaPorPilar?: string;
  /** La escala de la retrospectiva: de "mucho peor" a "mucho mejor". */
  escala?: ScalePoint[];
  /** Reemplazan a las preguntas abiertas de la primera vuelta. */
  preguntasAbiertas?: PreguntaAbierta[];
}

export interface Assessment {
  /** Identificador en URL y en base de datos. */
  key: string;
  title: string;
  /** Bajada de la pantalla inicial. */
  intro: string;
  /** Encabezado del paso de datos, ej. "Sobre tu emprendimiento". */
  orgFieldsTitle: string;
  orgFields: OrgField[];
  scale: ScalePoint[];
  pilares: Pilar[];
  globalBands: GlobalBand[];
  norteQuestion: string;
  norteOptions: NorteOption[];
  /** Párrafos introductorios de la devolución. Opcional. */
  lecturaGeneral?: string[];
  /** Matriz norte × nivel. Si está, reemplaza al `closing` del norte. */
  cruces?: Cruce[];
  /** Texto del mensaje de WhatsApp y del asunto de los correos. */
  shortName: string;

  /**
   * Cómo se escriben los puntajes en el informe.
   *
   * `suma` (por defecto) muestra "22 / 25"; `promedio` muestra "4,4 / 5,0".
   * Internamente siempre se suma: esto sólo cambia la presentación, así que
   * no afecta a las bandas ni a lo ya guardado.
   *
   * Es por cuestionario a propósito: un informe emitido se recalcula al abrir
   * su enlace, y cambiarlo para todos haría que los ya enviados se vieran
   * distinto de como se mandaron.
   */
  escalaPresentacion?: 'suma' | 'promedio';

  // ── El pilar que se propone trabajar ──
  /**
   * Orden de prioridad de los pilares para desempatar el pilar de foco.
   *
   * Cuando dos pilares empatan en el puntaje más bajo, gana el que aparezca
   * primero acá. La idea es que decida el criterio del acompañamiento
   * posterior y no el orden en que estén escritos los pilares. Los que no
   * figuren quedan después, en el orden del cuestionario.
   */
  prioridadFoco?: string[];
  /** Cómo se llama ese pilar en el informe. Por defecto, "Pilar de foco". */
  etiquetaFoco?: string;

  // ── Preguntas de texto libre ──
  /**
   * Preguntas abiertas al final del cuestionario. No puntúan: se guardan tal
   * cual y aparecen en la ficha de la persona y en los Excel.
   */
  preguntasAbiertas?: PreguntaAbierta[];

  // ── El cierre del informe ──
  /** Textos de la invitación al 360°, al pie del informe. */
  invitacion360?: Invitacion360Textos;
  /** La invitación a conversar con la que termina el informe. */
  cierre?: CierreInforme;

  // ── Segunda medición ──
  /** Preguntas retrospectivas y abiertas para la vuelta posterior. */
  seguimiento?: Seguimiento;
  /**
   * Cómo se llama cuando a la persona le fue bien en todos los pilares.
   * Por defecto, "Pilar a afinar": ahí no corresponde hablar de carencia.
   */
  etiquetaFocoAlto?: string;

  // ── Presentación pública ──
  /**
   * Estado con el que se siembra el cuestionario la primera vez. Después manda
   * la columna `activo` de la tabla, que se cambia desde el panel: esto sólo
   * decide si nace publicado o escondido. Un cuestionario inactivo no entra en
   * el listado público y sus rutas responden 404.
   */
  activo?: boolean;
  /**
   * Nombre con el que se ofrece en el sitio, cuando no coincide con el título
   * del test (ej. "Autoevaluación de la Persona Evaluada" para el cuestionario
   * "Stress Test de Robustez y Crecimiento del Líder").
   */
  nombrePublico?: string;
  /** Bajada corta bajo el nombre, ej. "La práctica de quien conduce el proceso". */
  subtitulo?: string;
  /** A quién está dirigido, en una o dos oraciones. */
  orientadoA?: string;
  /** Qué revisa el cuestionario, una idea por ítem. */
  explora?: string[];
  /** Qué se lleva quien lo responde. */
  aporta?: string;
  /**
   * Agrupa cuestionarios que se presentan juntos en el sitio. Los que
   * comparten grupo salen en el mismo bloque de la página de Servicios.
   */
  grupo?: string;

  // ── Evaluación 360° ──
  /**
   * Habilita invitar evaluadores al terminar la autoevaluación. Requiere que
   * todas las preguntas tengan `textoTercera`.
   */
  evaluacion360?: boolean;
  /** Días que tienen los evaluadores para responder. */
  dias360?: number;
  /** Cuántas personas se pueden invitar. */
  maxEvaluadores?: number;
  /**
   * Vínculos con la persona evaluada, para comparar la mirada de cada grupo
   * por separado (por ejemplo su jefatura contra su equipo).
   *
   * Sin vínculos definidos el 360° funciona como antes: una sola invitación
   * sin agrupar y un promedio único.
   */
  vinculos360?: Vinculo360[];
  /**
   * Qué dice el correo que recibe quien va a evaluar.
   *
   * Opcional: sin esto se usan los textos por defecto, distintos según haya
   * armado la ronda la persona evaluada o la empresa.
   */
  correoInvitacion360?: CorreoInvitacion360;
  /**
   * A dónde se manda el informe comparativo cuando se cierra la ronda.
   *
   * Vacío significa "a la persona evaluada", que es lo habitual. Se completa
   * cuando quien organiza la evaluación —recursos humanos, la jefatura— quiere
   * recibir los informes.
   */
  destinatario360?: string;
  /** Si es true, el evaluado recibe el informe aunque haya otro destinatario. */
  copiaAlEvaluado360?: boolean;
}

/**
 * Un grupo de evaluadores según su relación con la persona evaluada.
 *
 * `minimo` es lo que protege el anonimato: con una sola respuesta, el
 * "promedio" del grupo **es** esa respuesta y quien la dio queda expuesto. Los
 * grupos que no llegan a su mínimo no se muestran aparte; sus respuestas
 * siguen contando en el promedio general.
 */
export interface Vinculo360 {
  key: string;
  /** Cómo se nombra el grupo en el formulario y en el informe. */
  label: string;
  /** Aclaración bajo el título, en el formulario de invitación. */
  ayuda?: string;
  /** Cuántas personas se pueden invitar en este grupo. */
  max: number;
  /** Respuestas necesarias para mostrar el grupo por separado. Mínimo 2. */
  minimo: number;
}

/** ¿Está el cuestionario listo para usarse en 360°? */
export function listoPara360(a: Assessment): { ok: boolean; motivo?: string } {
  if (!a.evaluacion360) {
    return { ok: false, motivo: 'La evaluación 360° no está habilitada para este cuestionario.' };
  }
  const sinTexto = allQuestions(a).filter((q) => !q.textoTercera?.trim());
  if (sinTexto.length > 0) {
    const ids = sinTexto.slice(0, 3).map((q) => q.id).join(', ');
    // El mensaje lo lee quien edita el cuestionario: conviene que esté bien
    // escrito en singular y en plural, y que diga cuáles son.
    const cuales = sinTexto.length > 3 ? `${ids}…` : ids;
    return {
      ok: false,
      motivo:
        sinTexto.length === 1
          ? `Falta la versión en tercera persona de la afirmación ${cuales}.`
          : `Faltan las versiones en tercera persona de ${sinTexto.length} ` +
            `afirmaciones (${cuales}).`,
    };
  }
  return { ok: true };
}

/** Todas las preguntas de un cuestionario, en orden. */
export function allQuestions(a: Assessment): Question[] {
  return a.pilares.flatMap((p) => p.questions);
}

/** Puntaje máximo: 5 puntos por pregunta. */
export function maxTotal(a: Assessment): number {
  return allQuestions(a).length * 5;
}
