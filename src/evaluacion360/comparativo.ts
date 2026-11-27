import type { Assessment } from '../stress-test/types';
import { maxTotal } from '../stress-test/types';
import { computeResult, findBand, type StressResult } from '../stress-test/scoring';
import {
  etiquetaDiferencia,
  etiquetaPuntaje,
  promedioDe,
  type Presentacion,
} from '../stress-test/formato-puntaje';

export interface PilarComparado {
  key: string;
  name: string;
  /** Puntaje que se dio la propia persona. */
  auto: number;
  /** Promedio de los evaluadores, con un decimal. */
  terceros: number;
  /** auto − terceros. Positivo = se ve mejor de lo que la ven. */
  gap: number;
  maxPilar: number;
  /** Cómo leer el gap de este pilar. */
  lectura: 'alineado' | 'sobreestima' | 'subestima';
  /** Banda en la que cae el promedio de los evaluadores. */
  bandaTerceros: string;
  /**
   * Cuánto se dispersan las respuestas alrededor del promedio.
   *
   * Un promedio de 15 con todos puntuando 15 no dice lo mismo que uno donde
   * alguien puso 10 y otro 20: en el primer caso hay acuerdo, en el segundo
   * la persona se comporta distinto según con quién. Es desvío poblacional
   * (divide por n y no por n−1) porque los evaluadores no son una muestra de
   * nada: son todos los que respondieron.
   */
  desvio: number;
  /** El puntaje más bajo y el más alto que puso alguien. */
  minimo: number;
  maximo: number;
  /** Cómo leer esa dispersión en palabras. */
  acuerdo: 'alto' | 'medio' | 'bajo';
  /**
   * Los tres números tal como se escriben en el informe.
   *
   * En promedio la brecha se lee sola —"4,4 contra 3,2"— mientras que en suma
   * hay que hacer la cuenta. Vienen armados del servidor para que la pantalla,
   * el correo y el PDF digan exactamente lo mismo.
   */
  etiquetaAuto: string;
  etiquetaTerceros: string;
  etiquetaGap: string;
}

/**
 * La mirada de un grupo de evaluadores (la jefatura, los pares, el equipo).
 *
 * `visible` en false significa que ese grupo respondió, pero menos veces que
 * su mínimo: sus puntajes no se muestran para no exponer a quien respondió,
 * aunque sí cuentan en el promedio general.
 */
export interface GrupoComparado {
  key: string;
  label: string;
  invitados: number;
  respondieron: number;
  minimo: number;
  visible: boolean;
  /** Promedio del grupo por pilar, en el orden de los pilares. Vacío si no es visible. */
  pilares: {
    key: string;
    name: string;
    terceros: number;
    gap: number;
    etiquetaTerceros: string;
    etiquetaGap: string;
  }[];
  total: number;
  gapTotal: number;
  /** El total del grupo y su brecha, ya escritos. */
  etiquetaTotal: string;
  etiquetaGapTotal: string;
}

export interface Comparativo360 {
  evaluadores: number;
  /** Cómo se escriben los puntajes en este informe. */
  presentacion: Presentacion;
  /** El total de cada mirada, ya escrito. */
  etiquetaAuto: string;
  etiquetaTerceros: string;
  auto: StressResult;
  totalTerceros: number;
  maxTotal: number;
  gapTotal: number;
  lecturaGeneral: 'alineado' | 'sobreestima' | 'subestima';
  pilares: PilarComparado[];
  /** Pilar donde más se sobreestima: el punto ciego principal. */
  puntoCiego: PilarComparado | null;
  /** Pilar donde más lo valoran por encima de su propia mirada. */
  fortalezaOculta: PilarComparado | null;
  /**
   * La comparación abierta por vínculo. Vacío cuando el cuestionario no define
   * grupos, que es como funcionaba antes.
   */
  grupos: GrupoComparado[];
  /**
   * Grupos que respondieron pero no llegaron a su mínimo, por nombre. Sirve
   * para explicar en el informe por qué no aparecen.
   */
  gruposOcultos: string[];
}

/**
 * Un gap menor a este valor se considera coincidencia.
 *
 * En una escala de 5 puntos por afirmación, diferencias de hasta 2 puntos
 * sobre 25 entran dentro de lo que dos personas responden distinto sin que
 * signifique una diferencia real de percepción.
 */
const UMBRAL_ALINEADO = 2;

function leer(gap: number): 'alineado' | 'sobreestima' | 'subestima' {
  if (Math.abs(gap) <= UMBRAL_ALINEADO) return 'alineado';
  return gap > 0 ? 'sobreestima' : 'subestima';
}

/** Desvío estándar poblacional, redondeado a un decimal. */
function desvioEstandar(valores: number[]): number {
  if (valores.length < 2) return 0;
  const media = valores.reduce((a, b) => a + b, 0) / valores.length;
  const varianza =
    valores.reduce((s, v) => s + (v - media) ** 2, 0) / valores.length;
  return Math.round(Math.sqrt(varianza) * 10) / 10;
}

/**
 * Cuánto coinciden los evaluadores entre sí, en palabras.
 *
 * El umbral se mide contra el tamaño del pilar y no en puntos absolutos: un
 * desvío de 2 sobre 25 es poco, sobre 10 es mucho.
 */
function leerAcuerdo(desvio: number, maxPilar: number): 'alto' | 'medio' | 'bajo' {
  if (maxPilar <= 0) return 'alto';
  const proporcion = desvio / maxPilar;
  if (proporcion <= 0.06) return 'alto';
  if (proporcion <= 0.14) return 'medio';
  return 'bajo';
}

/**
 * Compara la autoevaluación con el promedio de los evaluadores.
 *
 * Se promedian los puntajes **por pilar** y no las respuestas pregunta por
 * pregunta: el informe se lee por pilar, y promediar respuestas individuales
 * daría una precisión que los datos no tienen (son tres personas).
 */
export function compararCon360(
  assessment: Assessment,
  answersAuto: Record<number, number>,
  norteKey: string,
  respuestasTerceros: Record<number, number>[],
  /**
   * Quiénes respondieron y de qué grupo, para abrir la comparación por
   * vínculo. Si no viene, el informe sale con un promedio único como siempre.
   */
  porVinculo?: { vinculo: string | null; answers: Record<number, number> }[],
  /** Invitados por grupo, respondieran o no: el informe dice cuántos faltaron. */
  invitadosPorVinculo?: Record<string, number>,
): Comparativo360 {
  const auto = computeResult(assessment, answersAuto, norteKey);
  const presentacion: Presentacion =
    assessment.escalaPresentacion === 'promedio' ? 'promedio' : 'suma';
  const totalPreguntas = assessment.pilares.reduce(
    (n, p) => n + p.questions.length,
    0,
  );

  // Cada evaluador produce su propio resultado; después se promedia por pilar.
  const resultadosTerceros = respuestasTerceros.map((r) =>
    computeResult(assessment, r, norteKey),
  );

  const pilares: PilarComparado[] = auto.pilares.map((p, i) => {
    const maxPilar = p.max;
    const puntajes = resultadosTerceros.map((r) => r.pilares[i].score);
    const promedio =
      puntajes.length > 0
        ? Math.round((puntajes.reduce((a, b) => a + b, 0) / puntajes.length) * 10) / 10
        : 0;
    const gap = Math.round((p.score - promedio) * 10) / 10;

    const pilarDef = assessment.pilares[i];
    // El promedio de varios evaluadores trae decimales, y con bandas escritas
    // en enteros puede caer entre dos. `findBand` elige la más alta que el
    // valor alcanza, en vez de dejarlo sin banda.
    const banda = findBand(pilarDef.bands, promedio);

    const desvio = desvioEstandar(puntajes);
    const preguntas = assessment.pilares[i].questions.length;

    return {
      key: p.key,
      name: p.name,
      auto: p.score,
      terceros: promedio,
      gap,
      maxPilar,
      lectura: leer(gap),
      bandaTerceros: banda?.title ?? '',
      desvio,
      minimo: puntajes.length > 0 ? Math.min(...puntajes) : 0,
      maximo: puntajes.length > 0 ? Math.max(...puntajes) : 0,
      acuerdo: leerAcuerdo(desvio, maxPilar),
      etiquetaAuto: etiquetaPuntaje(p.score, preguntas, presentacion),
      etiquetaTerceros: etiquetaPuntaje(promedio, preguntas, presentacion),
      etiquetaGap: etiquetaDiferencia(gap, preguntas, presentacion),
    };
  });

  const totalTerceros =
    Math.round(pilares.reduce((s, p) => s + p.terceros, 0) * 10) / 10;
  const gapTotal = Math.round((auto.total - totalTerceros) * 10) / 10;

  // El punto ciego y la fortaleza oculta sólo tienen sentido si la diferencia
  // supera el umbral; si todo está alineado no hay nada que señalar.
  const sobre = pilares.filter((p) => p.lectura === 'sobreestima');
  const sub = pilares.filter((p) => p.lectura === 'subestima');

  const { grupos, gruposOcultos } = compararPorVinculo(
    assessment,
    auto,
    norteKey,
    porVinculo ?? [],
    invitadosPorVinculo ?? {},
    presentacion,
  );

  return {
    evaluadores: respuestasTerceros.length,
    presentacion,
    etiquetaAuto: etiquetaPuntaje(auto.total, totalPreguntas, presentacion),
    etiquetaTerceros: etiquetaPuntaje(totalTerceros, totalPreguntas, presentacion),
    auto,
    totalTerceros,
    maxTotal: maxTotal(assessment),
    gapTotal,
    // El umbral general se escala con la cantidad de pilares.
    lecturaGeneral: leer(gapTotal / Math.max(1, pilares.length)),
    pilares,
    puntoCiego:
      sobre.length > 0
        ? sobre.reduce((a, b) => (b.gap > a.gap ? b : a))
        : null,
    fortalezaOculta:
      sub.length > 0 ? sub.reduce((a, b) => (b.gap < a.gap ? b : a)) : null,
    grupos,
    gruposOcultos,
  };
}

/**
 * Abre la comparación por vínculo, respetando el mínimo de cada grupo.
 *
 * Un grupo con menos respuestas que su mínimo se calcula igual pero se marca
 * como no visible y se devuelve sin puntajes: mostrar el "promedio" de una
 * sola persona es mostrar su respuesta con otro nombre.
 */
function compararPorVinculo(
  assessment: Assessment,
  auto: StressResult,
  norteKey: string,
  respuestas: { vinculo: string | null; answers: Record<number, number> }[],
  invitados: Record<string, number>,
  presentacion: Presentacion,
): { grupos: GrupoComparado[]; gruposOcultos: string[] } {
  const definidos = assessment.vinculos360 ?? [];
  if (definidos.length === 0) return { grupos: [], gruposOcultos: [] };

  const grupos: GrupoComparado[] = [];
  const ocultos: string[] = [];

  for (const v of definidos) {
    const delGrupo = respuestas.filter((r) => r.vinculo === v.key);
    // Nunca por debajo de 2: con una respuesta no hay promedio que valga.
    const minimo = Math.max(2, v.minimo ?? 2);
    const visible = delGrupo.length >= minimo;
    const invitadosDelGrupo = invitados[v.key] ?? delGrupo.length;

    if (delGrupo.length === 0 && invitadosDelGrupo === 0) continue;
    if (!visible && delGrupo.length > 0) ocultos.push(v.label);

    const resultados = delGrupo.map((r) => computeResult(assessment, r.answers, norteKey));
    const pilares = visible
      ? auto.pilares.map((p, i) => {
          const puntajes = resultados.map((r) => r.pilares[i].score);
          const promedio =
            Math.round((puntajes.reduce((a, b) => a + b, 0) / puntajes.length) * 10) / 10;
          const gap = Math.round((p.score - promedio) * 10) / 10;
          const preguntas = assessment.pilares[i].questions.length;
          return {
            key: p.key,
            name: p.name,
            terceros: promedio,
            gap,
            etiquetaTerceros: etiquetaPuntaje(promedio, preguntas, presentacion),
            etiquetaGap: etiquetaDiferencia(gap, preguntas, presentacion),
          };
        })
      : [];

    const total = Math.round(pilares.reduce((s, p) => s + p.terceros, 0) * 10) / 10;
    const totalPreguntas = assessment.pilares.reduce(
      (n, p) => n + p.questions.length,
      0,
    );
    const gapTotal = visible ? Math.round((auto.total - total) * 10) / 10 : 0;

    grupos.push({
      key: v.key,
      label: v.label,
      invitados: invitadosDelGrupo,
      respondieron: delGrupo.length,
      minimo,
      visible,
      pilares,
      total,
      gapTotal,
      etiquetaTotal: etiquetaPuntaje(total, totalPreguntas, presentacion),
      etiquetaGapTotal: etiquetaDiferencia(gapTotal, totalPreguntas, presentacion),
    });
  }

  return { grupos, gruposOcultos: ocultos };
}
