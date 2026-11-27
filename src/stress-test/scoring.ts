import type { Assessment, Band, GlobalLevel } from './types';
import { maxTotal } from './types';
import {
  etiquetaPuntaje,
  promedioDe,
  type Presentacion,
} from './formato-puntaje';

export interface PilarResult {
  key: string;
  name: string;
  score: number;
  /** Puntaje máximo de este pilar: 5 por afirmación. */
  max: number;
  bandTitle: string;
  /** Devolución como párrafo (cuestionarios que usan `text`). */
  bandText: string;
  /** Devolución como lista (cuestionarios que usan `bullets`). */
  bandBullets?: string[];
  /**
   * Qué tan bien le fue, de 0 (la banda más alta) a 3 (la más baja).
   *
   * Sale de **en qué banda cayó**, no de cortes fijos de puntaje: así un pilar
   * de tres afirmaciones y uno de siete se pintan bien los dos. Es lo que
   * decide el color del semáforo.
   */
  nivel: 0 | 1 | 2 | 3;
  /** El pilar más bajo del informe, el que se señala para trabajar. */
  esFoco: boolean;
  /** Cuántas afirmaciones entran en este puntaje. */
  preguntas: number;
  /** El puntaje de 1 a 5, para comparar pilares de distinto tamaño. */
  promedio: number;
  /** El puntaje tal como se escribe: "22 / 25" o "4,4 / 5,0". */
  etiqueta: string;
}

export interface StressResult {
  /** Cuestionario al que pertenece el resultado. */
  assessmentKey: string;
  assessmentTitle: string;
  /** Nombre corto, para el mensaje de WhatsApp y los asuntos de correo. */
  assessmentShortName: string;
  pilares: PilarResult[];
  total: number;
  maxTotal: number;
  /** Cómo se escriben los puntajes en este informe. */
  presentacion: Presentacion;
  /** El total de 1 a 5. */
  totalPromedio: number;
  /** El total tal como se escribe: "105 / 125" o "4,2 / 5,0". */
  etiquetaTotal: string;
  global: {
    level: GlobalLevel;
    title: string;
    perfil: string;
    text: string;
    closing: string;
  };
  /** Cierre según el norte elegido (y el nivel, si el cuestionario lo cruza). */
  norteClosing: string;
  /** Partes del cruce norte × nivel, cuando el cuestionario lo define. */
  cruce?: { lectura: string; diagnostico: string; primerPaso: string };
  /** Párrafos introductorios de la devolución. */
  lecturaGeneral?: string[];
  /**
   * El pilar más bajo, que es el que se propone trabajar.
   *
   * La etiqueta cambia según el caso: cuando a la persona le fue bien en todo
   * no corresponde hablar de una carencia, así que en lugar de "Pilar de foco"
   * se dice "Pilar a afinar".
   */
  foco: {
    key: string;
    name: string;
    etiqueta: string;
    /** true cuando todos los pilares cayeron en la banda más alta. */
    todoAlto: boolean;
  } | null;
  /**
   * El cierre del informe, ya armado para esta persona.
   *
   * Viene resuelto del servidor y no en partes sueltas: la pantalla, el correo
   * y el PDF lo muestran igual, y si la lógica viviera en cada uno terminarían
   * diciendo cosas distintas.
   *
   * `null` cuando el cuestionario no tiene configurada la agenda: un cierre
   * que invita a algo sin decir a dónde ir es peor que no tenerlo.
   */
  cierre: {
    /** Frase según el nivel alcanzado: el tono. */
    porNivel: string;
    /** Frase según el pilar de foco: el tema. */
    porFoco: string;
    /** El paso concreto que se propone. */
    pasoConcreto: string;
    agendaUrl: string;
    textoBoton: string;
    enlaceSecundario?: { texto: string; url: string };
  } | null;
}

/**
 * En qué banda cae un puntaje.
 *
 * Busca **la banda más alta cuyo mínimo no supere el puntaje**, en lugar de
 * pedir que el valor esté dentro de un rango cerrado. La diferencia importa
 * con puntajes decimales: el promedio de varios evaluadores en el 360° puede
 * dar 20,75 y, con bandas escritas en enteros (16–20 y 21–25), ese valor no
 * está en ninguna. Antes caía al respaldo —la última del array, que suele ser
 * la más baja— y el informe mostraba "atención prioritaria" para alguien que
 * estaba al borde de la banda más alta.
 *
 * Así además da igual si las bandas están escritas de mayor a menor o al
 * revés, y si entre una y otra quedó un hueco.
 */
export function findBand(bands: Band[], score: number): Band {
  if (!bands?.length) {
    throw new Error('El pilar no tiene bandas definidas.');
  }
  const ordenadas = [...bands].sort((a, b) => b.min - a.min);
  return (
    ordenadas.find((b) => score >= b.min) ?? ordenadas[ordenadas.length - 1]
  );
}

/** Etiquetas por defecto del pilar que se señala para trabajar. */
const ETIQUETA_FOCO = 'Pilar de foco';
const ETIQUETA_FOCO_ALTO = 'Pilar a afinar';

/**
 * En cuál de los cuatro niveles del semáforo cae un puntaje.
 *
 * Se calcula por **posición de la banda**, de la más alta a la más baja, y no
 * por cortes fijos de puntaje: los cortes servían mientras todos los pilares
 * tenían cinco afirmaciones, pero desde que se pueden editar un pilar puede
 * tener tres o siete y el rango deja de ser 5–25.
 *
 * Las bandas de un cuestionario no tienen por qué ser cuatro, así que la
 * posición se reparte proporcionalmente entre los cuatro niveles.
 */
export function nivelDeBanda(bands: Band[], score: number): 0 | 1 | 2 | 3 {
  if (!bands?.length) return 3;
  // De la más alta a la más baja, sin depender del orden en que estén escritas.
  const ordenadas = [...bands].sort((a, b) => b.min - a.min);
  // Mismo criterio que `findBand`: la más alta que el puntaje alcanza. Con
  // rangos cerrados, un decimal entre dos bandas quedaba sin nivel y se
  // pintaba del color más bajo.
  const i = ordenadas.findIndex((b) => score >= b.min);
  const pos = i === -1 ? ordenadas.length - 1 : i;
  return Math.min(3, Math.floor((pos * 4) / ordenadas.length)) as 0 | 1 | 2 | 3;
}

/**
 * Calcula el resultado de un cuestionario a partir de las respuestas
 * (mapa questionId → valor 1–5) y el "norte" elegido.
 */
export function computeResult(
  assessment: Assessment,
  answers: Record<number, number>,
  norteKey: string,
): StressResult {
  const presentacion: Presentacion =
    assessment.escalaPresentacion === 'promedio' ? 'promedio' : 'suma';

  const pilares: PilarResult[] = assessment.pilares.map((p) => {
    const score = p.questions.reduce((sum, q) => {
      const v = answers[q.id] ?? 0;
      if (!v) return sum;
      // Afirmaciones inversas: 5→1, 4→2, 3→3, 2→4, 1→5.
      return sum + (q.reverse ? 6 - v : v);
    }, 0);
    const band = findBand(p.bands, score);
    return {
      key: p.key,
      name: p.name,
      score,
      max: p.questions.length * 5,
      bandTitle: band.title,
      bandText: band.text ?? '',
      ...(band.bullets ? { bandBullets: band.bullets } : {}),
      nivel: nivelDeBanda(p.bands, score),
      // Se resuelve enseguida, cuando ya están todos los pilares calculados.
      esFoco: false,
      preguntas: p.questions.length,
      promedio: promedioDe(score, p.questions.length),
      etiqueta: etiquetaPuntaje(score, p.questions.length, presentacion),
    };
  });

  const foco = elegirFoco(assessment, pilares);
  if (foco) {
    const elegido = pilares.find((p) => p.key === foco.key);
    if (elegido) elegido.esFoco = true;
  }

  const total = pilares.reduce((sum, pr) => sum + pr.score, 0);
  const totalPreguntas = pilares.reduce((n, pr) => n + pr.preguntas, 0);

  const gb =
    assessment.globalBands.find((b) => total >= b.min && total <= b.max) ??
    assessment.globalBands[assessment.globalBands.length - 1];

  // El cierre sale del cruce norte × nivel si el cuestionario lo define;
  // si no, del texto fijo de la opción de norte.
  const cruce = assessment.cruces?.find(
    (c) => c.norteKey === norteKey && c.level === gb.level,
  );
  const norte = assessment.norteOptions.find((o) => o.key === norteKey);

  return {
    assessmentKey: assessment.key,
    assessmentTitle: assessment.title,
    assessmentShortName: assessment.shortName,
    pilares,
    total,
    maxTotal: maxTotal(assessment),
    presentacion,
    totalPromedio: promedioDe(total, totalPreguntas),
    etiquetaTotal: etiquetaPuntaje(total, totalPreguntas, presentacion),
    global: {
      level: gb.level,
      title: gb.title,
      perfil: gb.perfil,
      text: gb.text,
      closing: gb.closing,
    },
    norteClosing: cruce?.diagnostico ?? norte?.closing ?? '',
    ...(cruce
      ? {
          cruce: {
            lectura: cruce.lectura,
            diagnostico: cruce.diagnostico,
            primerPaso: cruce.primerPaso,
          },
        }
      : {}),
    ...(assessment.lecturaGeneral
      ? { lecturaGeneral: assessment.lecturaGeneral }
      : {}),
    foco,
    cierre: armarCierre(assessment, gb.level, foco),
  };
}

/**
 * El cierre del informe para esta persona.
 *
 * Se arma con el tono que da el nivel alcanzado más el tema que da el pilar de
 * foco. Las dos partes son opcionales: si el cuestionario no tiene escrita la
 * frase para ese nivel o para ese pilar, se omite esa parte en lugar de
 * mostrar un hueco.
 */
function armarCierre(
  assessment: Assessment,
  level: GlobalLevel,
  foco: StressResult['foco'],
): StressResult['cierre'] {
  const c = assessment.cierre;
  const agendaUrl = c?.agendaUrl?.trim();
  // Sin a dónde mandar a la persona, no hay cierre que mostrar.
  if (!agendaUrl) return null;

  return {
    porNivel: c?.porNivel?.find((x) => x.level === level)?.texto?.trim() ?? '',
    porFoco:
      (foco && c?.porFoco?.find((x) => x.pilarKey === foco.key)?.texto?.trim()) || '',
    pasoConcreto: c?.pasoConcreto?.trim() ?? '',
    agendaUrl,
    textoBoton: c?.textoBoton?.trim() || 'Agendar una conversación',
    ...(c?.enlaceSecundario?.url?.trim() && c?.enlaceSecundario?.texto?.trim()
      ? { enlaceSecundario: c.enlaceSecundario }
      : {}),
  };
}

/**
 * Cuál es el pilar que se propone trabajar.
 *
 * Es el de menor puntaje. **El empate no se resuelve por el orden en que
 * estén escritos los pilares**: eso haría que la recomendación dependiera de
 * un detalle de edición. Se usa el orden de prioridad que define el
 * cuestionario (`prioridadFoco`), pensado para que gane el pilar que mejor
 * continúa en el acompañamiento posterior; si no está definido, se cae al
 * orden de los pilares.
 *
 * Cuando todos cayeron en la banda más alta no corresponde señalar una
 * carencia: ahí la etiqueta habla de afinar, no de foco.
 */
function elegirFoco(
  assessment: Assessment,
  pilares: PilarResult[],
): StressResult['foco'] {
  if (pilares.length === 0) return null;

  const minimo = Math.min(...pilares.map((p) => p.score));
  const empatados = pilares.filter((p) => p.score === minimo);

  const prioridad = assessment.prioridadFoco ?? [];
  const posicion = (key: string) => {
    const i = prioridad.indexOf(key);
    // Lo que no esté en la lista va después, en el orden de los pilares.
    return i === -1 ? prioridad.length + pilares.findIndex((p) => p.key === key) : i;
  };
  const elegido = [...empatados].sort((a, b) => posicion(a.key) - posicion(b.key))[0];

  const todoAlto = pilares.every((p) => p.nivel === 0);

  return {
    key: elegido.key,
    name: elegido.name,
    etiqueta: todoAlto
      ? assessment.etiquetaFocoAlto?.trim() || ETIQUETA_FOCO_ALTO
      : assessment.etiquetaFoco?.trim() || ETIQUETA_FOCO,
    todoAlto,
  };
}
