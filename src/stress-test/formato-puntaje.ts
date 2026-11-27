/**
 * Cómo se muestra un puntaje: como suma o como promedio.
 *
 * Internamente **siempre se suma**: es lo que está guardado en cada envío y lo
 * que usan las bandas, así que cambiar esto no toca ni un dato. Lo único que
 * cambia es cómo se escribe el número en el informe.
 *
 * El promedio tiene dos ventajas sobre la suma:
 *
 * * **Los pilares se comparan entre sí.** Desde que se pueden editar, un pilar
 *   puede tener tres afirmaciones y otro siete: "15 contra 35" no dice nada,
 *   "5,0 contra 5,0" dice que en los dos le fue igual de bien.
 * * **Las brechas se leen solas.** "El líder ve 4,4 y el equipo 3,2" se
 *   entiende al instante; "22 contra 16" obliga a hacer la cuenta.
 *
 * Es una decisión por cuestionario y no global, porque un informe ya emitido
 * se recalcula al abrir su enlace: cambiarlo para todos haría que los que ya
 * se enviaron pasaran a verse distinto.
 */

export type Presentacion = 'suma' | 'promedio';

/** Un número con un decimal y coma, como se escribe en español. */
export function unDecimal(n: number): string {
  return n.toFixed(1).replace('.', ',');
}

/** El promedio de un puntaje, de 1 a 5, con un decimal. */
export function promedioDe(score: number, preguntas: number): number {
  if (preguntas <= 0) return 0;
  return Math.round((score / preguntas) * 10) / 10;
}

/**
 * El puntaje tal como se escribe en el informe: "22 / 25" o "4,4 / 5,0".
 *
 * `preguntas` es la cantidad de afirmaciones que entran en ese puntaje: la del
 * pilar, o la del cuestionario entero para el total.
 */
export function etiquetaPuntaje(
  score: number,
  preguntas: number,
  presentacion: Presentacion,
): string {
  if (presentacion === 'promedio') {
    return `${unDecimal(promedioDe(score, preguntas))} / ${unDecimal(5)}`;
  }
  return `${score} / ${preguntas * 5}`;
}

/**
 * Una diferencia entre dos puntajes, con su signo: "+6" o "+1,2".
 *
 * Se usa en el 360°, donde lo que importa es el tamaño de la brecha entre la
 * mirada propia y la del resto.
 */
export function etiquetaDiferencia(
  diferencia: number,
  preguntas: number,
  presentacion: Presentacion,
): string {
  const v =
    presentacion === 'promedio' ? promedioDe(diferencia, preguntas) : diferencia;
  const texto = presentacion === 'promedio' ? unDecimal(Math.abs(v)) : String(Math.abs(v));
  return `${v > 0 ? '+' : v < 0 ? '−' : ''}${texto}`;
}
