import type { Assessment } from './types';

/**
 * Esqueleto de un cuestionario recién creado desde el panel.
 *
 * Tiene que ser **válido desde el primer guardado**: `validarYNormalizar`
 * rechaza pilares sin afirmaciones, afirmaciones vacías y bandas que dejen
 * puntajes al descubierto. Por eso la plantilla no viene en blanco sino con
 * tres afirmaciones de ejemplo y las bandas ya calzadas a ese rango (3 a 15).
 *
 * Quien lo crea después reemplaza los textos; lo importante es que pueda
 * guardar en cualquier momento sin pelearse con las validaciones.
 */

/** Convierte un título en identificador de URL: "Mi Test 2026" → "mi-test-2026". */
export function keyDesdeTitulo(titulo: string): string {
  const base = titulo
    .normalize('NFD')
    // Quita las marcas diacríticas: "Líder" → "Lider".
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  // Un título hecho sólo de signos no deja nada utilizable.
  return base || 'cuestionario';
}

export function plantillaNueva(title: string): Assessment {
  return {
    key: keyDesdeTitulo(title),
    title,
    shortName: title,
    intro:
      'Respondé con sinceridad: no hay respuestas correctas. Al terminar vas a ' +
      'recibir una devolución con tu resultado por pilar.',
    orgFieldsTitle: 'Sobre vos',
    orgFields: [
      {
        key: 'nombreEmprendimiento',
        label: 'Organización',
        placeholder: 'Nombre de tu organización',
      },
      {
        key: 'sector',
        label: 'Sector',
        placeholder: 'Elegí una opción',
        options: ['Servicios', 'Industria', 'Comercio', 'Tecnología', 'Otro'],
      },
    ],
    scale: [
      { value: 1, label: 'Totalmente en desacuerdo' },
      { value: 2, label: 'En desacuerdo' },
      { value: 3, label: 'Ni de acuerdo ni en desacuerdo' },
      { value: 4, label: 'De acuerdo' },
      { value: 5, label: 'Totalmente de acuerdo' },
    ],
    pilares: [
      {
        key: 'pilar1',
        name: 'Pilar 1',
        questions: [
          { id: 1, text: 'Primera afirmación del pilar.' },
          { id: 2, text: 'Segunda afirmación del pilar.' },
          { id: 3, text: 'Tercera afirmación del pilar.' },
        ],
        // Con 3 afirmaciones el rango va de 3 a 15, sin huecos entre bandas.
        bands: [
          { min: 13, max: 15, title: 'Alto', text: 'Devolución para puntaje alto.' },
          { min: 10, max: 12, title: 'Medio alto', text: 'Devolución para puntaje medio alto.' },
          { min: 7, max: 9, title: 'Medio bajo', text: 'Devolución para puntaje medio bajo.' },
          { min: 3, max: 6, title: 'Bajo', text: 'Devolución para puntaje bajo.' },
        ],
      },
    ],
    globalBands: [
      {
        level: 'alto',
        min: 13,
        max: 15,
        title: 'Nivel alto',
        perfil: 'Perfil del nivel alto',
        text: 'Descripción del resultado general en este nivel.',
        closing: 'Qué conviene hacer a partir de acá.',
      },
      {
        level: 'medio',
        min: 10,
        max: 12,
        title: 'Nivel medio',
        perfil: 'Perfil del nivel medio',
        text: 'Descripción del resultado general en este nivel.',
        closing: 'Qué conviene hacer a partir de acá.',
      },
      {
        level: 'bajo',
        min: 7,
        max: 9,
        title: 'Nivel bajo',
        perfil: 'Perfil del nivel bajo',
        text: 'Descripción del resultado general en este nivel.',
        closing: 'Qué conviene hacer a partir de acá.',
      },
      {
        level: 'muyBajo',
        min: 3,
        max: 6,
        title: 'Nivel muy bajo',
        perfil: 'Perfil del nivel muy bajo',
        text: 'Descripción del resultado general en este nivel.',
        closing: 'Qué conviene hacer a partir de acá.',
      },
    ],
    norteQuestion: '¿Cuál es tu foco principal hoy?',
    norteOptions: [
      { key: 'opcion1', label: 'Primera opción', closing: 'Cierre para quien elige esta opción.' },
      { key: 'opcion2', label: 'Segunda opción', closing: 'Cierre para quien elige esta opción.' },
    ],
    lecturaGeneral: [
      'Este diagnóstico ofrece una lectura de tu situación actual a partir de tus propias respuestas.',
    ],
    // Nace escondido: se publica desde el panel cuando el contenido está listo.
    activo: false,
  };
}

/**
 * Copia de un cuestionario existente, lista para guardarse con otra key.
 *
 * Se replica el contenido entero —pilares, bandas, cruces, textos— y se dejan
 * afuera las cosas que no deben heredarse:
 *
 * - la **key**, que es la clave primaria y viaja en la URL;
 * - el **estado de publicación**: la copia siempre nace escondida;
 * - el **nombre corto**, que pasa a ser el título nuevo. Si se heredara, la
 *   copia se presentaría con el nombre del original en el asunto de los
 *   correos, en el mensaje de WhatsApp y en los filtros del panel, y serían
 *   indistinguibles.
 */
export function duplicar(origen: Assessment, title: string): Assessment {
  return {
    ...structuredClone(origen),
    key: keyDesdeTitulo(title),
    title,
    shortName: title,
    activo: false,
  };
}
