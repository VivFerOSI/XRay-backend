/**
 * La paleta del semáforo de pilares, en un solo lugar.
 *
 * Estaba repetida en la pantalla, en los dos correos y en el PDF, con los
 * cortes de puntaje copiados en cada uno. Cuando el cliente pidió cambiar los
 * colores había que tocar cuatro archivos y era cuestión de tiempo que alguno
 * quedara distinto.
 *
 * El índice es el `nivel` que calcula el motor (0 = la banda más alta), no el
 * puntaje: así un pilar de tres afirmaciones y uno de siete se pintan bien los
 * dos.
 */
export const COLOR_NIVEL = [
  '#10B981', // verde
  '#EAB308', // amarillo
  '#F97316', // anaranjado
  '#EF4444', // rojo
] as const;

/** Color del semáforo para un nivel, con el más bajo como respaldo. */
export function colorNivel(nivel: number): string {
  return COLOR_NIVEL[nivel] ?? COLOR_NIVEL[COLOR_NIVEL.length - 1];
}
