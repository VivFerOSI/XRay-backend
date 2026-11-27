import { escapeHtml } from '../escape-html';
import type { Comparativo360 } from '../../evaluacion360/comparativo';
import type {
  CorreoInvitacion360,
  OrigenRonda,
  TextoInvitacion,
} from '../../stress-test/types';

const NAVY = '#0F1E3C';
const GOLD = '#C8922A';
const OFFWHITE = '#F7F5F0';

function marco(contenido: string, titulo: string): string {
  return `<!DOCTYPE html>
<html lang="es">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(titulo)}</title></head>
<body style="margin:0;padding:0;background-color:${OFFWHITE};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${OFFWHITE};">
  <tr><td align="center" style="padding:24px 12px;">
    <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;">
      <tr><td style="background-color:${NAVY};border-radius:10px 10px 0 0;padding:26px 32px;font-family:Arial,Helvetica,sans-serif;">
        <p style="margin:0;font-size:20px;font-weight:bold;color:#FFFFFF;letter-spacing:1px;">X<span style="color:${GOLD};">-</span>RAY</p>
      </td></tr>
      ${contenido}
      <tr><td style="background-color:${NAVY};border-radius:0 0 10px 10px;padding:20px 32px;font-family:Arial,Helvetica,sans-serif;">
        <p style="margin:0;font-size:12px;color:rgba(255,255,255,0.55);">
          <a href="https://x-ray.ar" style="color:${GOLD};text-decoration:none;">x-ray.ar</a> &nbsp;&middot;&nbsp;
          <a href="mailto:servicios1@x-ray.ar" style="color:${GOLD};text-decoration:none;">servicios1@x-ray.ar</a>
        </p>
      </td></tr>
    </table>
  </td></tr>
</table>
</body></html>`;
}

function boton(url: string, texto: string): string {
  return `<tr><td align="center" style="background-color:#FFFFFF;padding:10px 32px 30px 32px;">
    <a href="${url}" style="display:inline-block;background-color:${GOLD};color:#FFFFFF;font-family:Arial,Helvetica,sans-serif;font-size:14px;font-weight:bold;text-decoration:none;padding:14px 32px;border-radius:24px;">${escapeHtml(texto)}</a>
  </td></tr>`;
}

const fecha = (d: Date) =>
  new Date(d).toLocaleDateString('es-AR', {
    day: 'numeric',
    month: 'long',
    timeZone: 'America/Argentina/Buenos_Aires',
  });

/**
 * Lo que se dice en cada caso, cuando el cuestionario no trae textos propios.
 *
 * Son dos redacciones y no una con el nombre cambiado. Si la ronda la inicia
 * la persona evaluada, haber sido elegido es cierto y conviene nombrarlo: es
 * lo que hace que alguien se tome diez minutos. Si la organiza la empresa,
 * repetir que "te eligió" es falso y además induce las dos reacciones que
 * dejan un 360° sin información —callarse por miedo a ser reconocido, o
 * contestar lo que se supone que el jefe quiere leer—. Por eso ahí se aclara
 * quién armó la lista, y el anonimato se promete nombrando a la persona
 * evaluada: lo que se teme no es que lo lea cualquiera, es que lo lea ella.
 */
const POR_DEFECTO: Record<OrigenRonda, Required<TextoInvitacion>> = {
  persona: {
    asunto: '{evaluado} te invitó a aportar tu mirada',
    presentacion:
      '{evaluado} está haciendo un diagnóstico de su liderazgo y te eligió para aportar tu mirada.',
    anonimato:
      'Tus respuestas son anónimas: se promedian con las de las otras personas invitadas, así que nadie va a saber qué respondiste vos.',
  },
  empresa: {
    asunto: 'Tu mirada para una evaluación',
    presentacion:
      'Se está haciendo un diagnóstico sobre la manera de trabajar de {evaluado}, y tu mirada es una de las que lo componen. La lista de quienes responden la armó quien coordina el proceso, no {evaluado}.',
    anonimato:
      'Tus respuestas son anónimas: el informe muestra el promedio del grupo y nunca una respuesta individual, así que {evaluado} no puede saber qué contestaste vos.',
  },
};

/** Los textos que corresponden, con lo cargado en el cuestionario si lo hay. */
function resolverTextos(
  origen: OrigenRonda,
  textos?: CorreoInvitacion360,
): Required<TextoInvitacion> {
  const base = POR_DEFECTO[origen] ?? POR_DEFECTO.persona;
  const propio = origen === 'empresa' ? textos?.porEmpresa : textos?.porPersona;
  return {
    asunto: propio?.asunto?.trim() || base.asunto,
    presentacion: propio?.presentacion?.trim() || base.presentacion,
    anonimato: propio?.anonimato?.trim() || base.anonimato,
  };
}

/**
 * Reemplaza {evaluado} y {cuestionario}, destacando el valor.
 *
 * Se escapa primero la plantilla y después se insertan los valores ya
 * escapados: así ni el texto que se carga en el panel ni el nombre de una
 * persona pueden meter etiquetas en el correo.
 */
function interpolar(plantilla: string, valores: Record<string, string>): string {
  let salida = escapeHtml(plantilla);
  for (const [clave, valor] of Object.entries(valores)) {
    salida = salida
      .split(`{${clave}}`)
      .join(`<strong style="color:${NAVY};">${escapeHtml(valor)}</strong>`);
  }
  return salida;
}

/** Lo mismo en texto plano, para el asunto. */
function interpolarPlano(plantilla: string, valores: Record<string, string>): string {
  let salida = plantilla;
  for (const [clave, valor] of Object.entries(valores)) {
    salida = salida.split(`{${clave}}`).join(valor);
  }
  return salida;
}

export interface InvitacionData {
  nombreEvaluador: string;
  nombreEvaluado: string;
  titulo: string;
  url: string;
  venceEl: Date;
  /** Quién armó la ronda. Sin esto se asume la propia persona evaluada. */
  origen?: OrigenRonda;
  /**
   * Cuántas afirmaciones tiene el formulario.
   *
   * Antes el correo decía "25 afirmaciones" fijo, que era cierto para los
   * tres cuestionarios de entonces. Ahora que se pueden crear cuestionarios
   * de cualquier tamaño el número tiene que salir del formulario real:
   * prometer 25 y mostrar 40 es la forma más rápida de que alguien lo
   * abandone por la mitad.
   */
  preguntas?: number;
  /** Textos propios del cuestionario, si se cargaron. */
  textos?: CorreoInvitacion360;
}

/** El asunto del correo de invitación, ya resuelto. */
export function asuntoInvitacion360(d: InvitacionData): string {
  const t = resolverTextos(d.origen ?? 'persona', d.textos);
  return interpolarPlano(t.asunto, {
    evaluado: d.nombreEvaluado,
    cuestionario: d.titulo,
  });
}

export function renderInvitacion360(d: InvitacionData): string {
  const t = resolverTextos(d.origen ?? 'persona', d.textos);
  const valores = { evaluado: d.nombreEvaluado, cuestionario: d.titulo };
  // Unos 25 segundos por afirmación, que es la cuenta que daba el texto fijo.
  const minutos = d.preguntas ? Math.max(3, Math.round(d.preguntas * 0.4)) : 0;
  const cuanto = d.preguntas
    ? `Son ${d.preguntas} afirmaciones sobre su manera de trabajar y toma unos ${minutos} minutos. `
    : '';

  return marco(
    `<tr><td style="background-color:#FFFFFF;padding:30px 32px 10px 32px;font-family:Arial,Helvetica,sans-serif;">
      <p style="margin:0 0 14px 0;font-size:16px;color:${NAVY};">Hola ${escapeHtml(d.nombreEvaluador)},</p>
      <p style="margin:0 0 14px 0;font-size:14px;line-height:22px;color:#4B5563;">
        ${interpolar(t.presentacion, valores)}
      </p>
      <p style="margin:0 0 14px 0;font-size:14px;line-height:22px;color:#4B5563;">
        ${cuanto}${interpolar(t.anonimato, valores)}
      </p>
      <p style="margin:0;font-size:14px;line-height:22px;color:#4B5563;">
        Tenés tiempo hasta el <strong style="color:${NAVY};">${fecha(d.venceEl)}</strong>.
      </p>
    </td></tr>
    ${boton(d.url, 'Responder la evaluación')}`,
    'Te invitaron a una evaluación',
  );
}

export function renderRecordatorio360(d: InvitacionData): string {
  return marco(
    `<tr><td style="background-color:#FFFFFF;padding:30px 32px 10px 32px;font-family:Arial,Helvetica,sans-serif;">
      <p style="margin:0 0 14px 0;font-size:16px;color:${NAVY};">Hola ${escapeHtml(d.nombreEvaluador)},</p>
      <p style="margin:0 0 14px 0;font-size:14px;line-height:22px;color:#4B5563;">
        Te escribimos para recordarte la evaluación de
        <strong style="color:${NAVY};">${escapeHtml(d.nombreEvaluado)}</strong>. Son 10 minutos y tus
        respuestas son anónimas.
      </p>
      <p style="margin:0;font-size:14px;line-height:22px;color:#4B5563;">
        El plazo vence el <strong style="color:${NAVY};">${fecha(d.venceEl)}</strong>. Si no llegás,
        el informe se arma igual con lo que haya.
      </p>
    </td></tr>
    ${boton(d.url, 'Responder ahora')}`,
    'Recordatorio de evaluación',
  );
}

export interface Comparativo360EmailData {
  nombreContacto: string;
  comparativo: Comparativo360;
  reportUrl: string;
}

/** Barra doble: la mirada propia y la de los demás, una sobre otra. */
function barraDoble(auto: number, terceros: number, max: number): string {
  const pa = Math.round((auto / max) * 100);
  const pt = Math.round((terceros / max) * 100);
  const fila = (pct: number, color: string, etiqueta: string) => `
    <tr>
      <td width="58" style="font-family:Arial,Helvetica,sans-serif;font-size:10px;color:#9CA3AF;padding:1px 6px 1px 0;">${etiqueta}</td>
      <td>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#E5E7EB;border-radius:4px;table-layout:fixed;">
          <tr>
            <td width="${pct}%" height="8" style="background-color:${color};border-radius:4px;font-size:0;line-height:0;">&nbsp;</td>
            ${pct >= 100 ? '' : `<td width="${100 - pct}%" height="8" style="font-size:0;line-height:0;">&nbsp;</td>`}
          </tr>
        </table>
      </td>
    </tr>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
    ${fila(pa, NAVY, 'Vos')}
    ${fila(pt, GOLD, 'Tu equipo')}
  </table>`;
}

export function renderComparativo360(d: Comparativo360EmailData): string {
  const c = d.comparativo;

  const filas = c.pilares
    .map((p) => {
      const signo = p.gap > 0 ? '+' : '';
      const colorGap =
        p.lectura === 'alineado' ? '#6B7280' : p.lectura === 'sobreestima' ? '#F59E0B' : '#10B981';
      return `<tr><td style="padding:0 0 16px 0;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
          <tr>
            <td style="font-family:Arial,Helvetica,sans-serif;font-size:13px;color:${NAVY};padding-bottom:5px;">${escapeHtml(p.name)}</td>
            <td align="right" style="font-family:Arial,Helvetica,sans-serif;font-size:12px;color:${colorGap};padding-bottom:5px;white-space:nowrap;">
              ${escapeHtml(p.etiquetaAuto)} vs ${escapeHtml(p.etiquetaTerceros)} &nbsp;(${escapeHtml(p.etiquetaGap)})
            </td>
          </tr>
        </table>
        ${barraDoble(p.auto, p.terceros, p.maxPilar)}
        ${
          // Cuánto coinciden entre sí: un mismo promedio puede venir de
          // acuerdo o de miradas opuestas, y no significan lo mismo.
          p.minimo !== p.maximo
            ? `<p style="margin:4px 0 0 0;font-family:Arial,Helvetica,sans-serif;font-size:11px;color:#9CA3AF;">
                 ${
                   p.acuerdo === 'bajo'
                     ? 'Hay miradas muy distintas'
                     : p.acuerdo === 'medio'
                       ? 'Coinciden a medias'
                       : 'Coinciden entre sí'
                 } &mdash; puntuaron entre ${p.minimo} y ${p.maximo}
               </p>`
            : ''
        }
      </td></tr>`;
    })
    .join('');

  const lectura =
    c.lecturaGeneral === 'alineado'
      ? 'Tu mirada y la de tu equipo coinciden bastante. Es una buena señal: significa que lo que ves de vos mismo se parece a lo que proyectás.'
      : c.lecturaGeneral === 'sobreestima'
        ? 'Tu equipo te puntuó por debajo de cómo te ves vos. No significa que estés equivocado, pero sí que hay aspectos de tu gestión que no se perciben como vos los vivís.'
        : 'Tu equipo te puntuó por encima de tu propia mirada. Sos más duro con vos mismo de lo que son los demás: puede haber fortalezas que no te estás reconociendo.';

  const destacado = (titulo: string, p: NonNullable<Comparativo360['puntoCiego']>, color: string) => `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-left:3px solid ${color};background-color:${OFFWHITE};border-radius:4px;margin-bottom:10px;">
      <tr><td style="padding:14px 18px;font-family:Arial,Helvetica,sans-serif;">
        <p style="margin:0 0 4px 0;font-size:11px;text-transform:uppercase;letter-spacing:1px;color:${color};font-weight:bold;">${escapeHtml(titulo)}</p>
        <p style="margin:0;font-size:13px;line-height:20px;color:#374151;">
          <strong style="color:${NAVY};">${escapeHtml(p.name)}</strong> &mdash;
          vos ${escapeHtml(p.etiquetaAuto)}, tu equipo ${escapeHtml(p.etiquetaTerceros)}.
        </p>
      </td></tr>
    </table>`;

  // La comparación abierta por vínculo. Sólo se arma si el cuestionario define
  // grupos y alguno llegó a su mínimo de respuestas: mostrar el "promedio" de
  // una sola persona sería mostrar su respuesta.
  const visibles = (c.grupos ?? []).filter((g) => g.visible);
  const ocultos = c.gruposOcultos ?? [];
  const porGrupo =
    visibles.length === 0
      ? ''
      : `<tr><td style="background-color:#FFFFFF;padding:18px 32px 6px 32px;font-family:Arial,Helvetica,sans-serif;">
          <p style="margin:0 0 4px 0;font-size:16px;font-weight:bold;color:${NAVY};">Según quién te mira</p>
          <p style="margin:0 0 16px 0;font-size:13px;line-height:20px;color:#6B7280;">
            La misma comparación, abierta por grupo.
          </p>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            ${visibles
              .map(
                (g) => `<tr><td style="padding:0 0 14px 0;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${OFFWHITE};border-radius:6px;">
                    <tr><td style="padding:14px 18px;font-family:Arial,Helvetica,sans-serif;">
                      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                        <tr>
                          <td style="font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:bold;color:${NAVY};">${escapeHtml(g.label)}</td>
                          <td align="right" style="font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#6B7280;white-space:nowrap;">
                            ${escapeHtml(g.etiquetaTotal)} &nbsp;(${escapeHtml(g.etiquetaGapTotal)})
                          </td>
                        </tr>
                      </table>
                      <p style="margin:6px 0 0 0;font-size:12px;line-height:19px;color:#6B7280;">
                        ${g.respondieron} de ${g.invitados} ${g.invitados === 1 ? 'respondió' : 'respondieron'}.
                        ${
                          g.gapTotal > 2
                            ? 'Te ven por debajo de como te ves vos.'
                            : g.gapTotal < -2
                              ? 'Te ven por encima de tu propia mirada.'
                              : 'Coinciden bastante con tu mirada.'
                        }
                      </p>
                    </td></tr>
                  </table>
                </td></tr>`,
              )
              .join('')}
          </table>
          ${
            ocultos.length > 0
              ? `<p style="margin:0 0 6px 0;font-size:12px;line-height:19px;color:#9CA3AF;">
                  ${escapeHtml(ocultos.join(' y '))} no ${ocultos.length === 1 ? 'aparece' : 'aparecen'} por separado:
                  respondieron menos personas de las necesarias y mostrar ese promedio sería mostrar
                  quién dijo qué. Sus respuestas igual cuentan en el total de arriba.
                </p>`
              : ''
          }
        </td></tr>`;

  return marco(
    `<tr><td style="background-color:#FFFFFF;padding:30px 32px 6px 32px;font-family:Arial,Helvetica,sans-serif;">
      <p style="margin:0 0 14px 0;font-size:16px;color:${NAVY};">Hola ${escapeHtml(d.nombreContacto)},</p>
      <p style="margin:0;font-size:14px;line-height:22px;color:#4B5563;">
        Ya está tu informe comparativo. Respondieron
        <strong style="color:${NAVY};">${c.evaluadores} ${c.evaluadores === 1 ? 'persona' : 'personas'}</strong>
        de las que invitaste.
      </p>
    </td></tr>

    <tr><td style="background-color:#FFFFFF;padding:20px 32px 6px 32px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid ${GOLD};border-radius:8px;">
        <tr><td style="padding:20px;font-family:Arial,Helvetica,sans-serif;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td style="font-family:Arial,Helvetica,sans-serif;">
                <p style="margin:0;font-size:11px;color:#9CA3AF;text-transform:uppercase;letter-spacing:1px;">Tu mirada</p>
                <p style="margin:2px 0 0 0;font-size:24px;font-weight:bold;color:${NAVY};">${escapeHtml(c.etiquetaAuto)}</p>
              </td>
              <td align="center" style="font-family:Arial,Helvetica,sans-serif;font-size:11px;color:#9CA3AF;">de ${c.maxTotal}</td>
              <td align="right" style="font-family:Arial,Helvetica,sans-serif;">
                <p style="margin:0;font-size:11px;color:#9CA3AF;text-transform:uppercase;letter-spacing:1px;">Tu equipo</p>
                <p style="margin:2px 0 0 0;font-size:24px;font-weight:bold;color:${GOLD};">${escapeHtml(c.etiquetaTerceros)}</p>
              </td>
            </tr>
          </table>
          <p style="margin:14px 0 0 0;font-size:13px;line-height:20px;color:#4B5563;">${escapeHtml(lectura)}</p>
        </td></tr>
      </table>
    </td></tr>

    <tr><td style="background-color:#FFFFFF;padding:24px 32px 6px 32px;font-family:Arial,Helvetica,sans-serif;">
      <p style="margin:0 0 16px 0;font-size:16px;font-weight:bold;color:${NAVY};">Pilar por pilar</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${filas}</table>
    </td></tr>

    ${
      c.puntoCiego || c.fortalezaOculta
        ? `<tr><td style="background-color:#FFFFFF;padding:10px 32px 6px 32px;">
            ${c.puntoCiego ? destacado('Dónde más se diferencian', c.puntoCiego, '#F59E0B') : ''}
            ${c.fortalezaOculta ? destacado('Te valoran más de lo que creés', c.fortalezaOculta, '#10B981') : ''}
          </td></tr>`
        : ''
    }

    ${porGrupo}

    ${boton(d.reportUrl, 'Ver mi informe completo')}`,
    'Tu informe comparativo',
  );
}

export function renderSin360(nombre: string): string {
  return marco(
    `<tr><td style="background-color:#FFFFFF;padding:30px 32px 30px 32px;font-family:Arial,Helvetica,sans-serif;">
      <p style="margin:0 0 14px 0;font-size:16px;color:${NAVY};">Hola ${escapeHtml(nombre)},</p>
      <p style="margin:0 0 14px 0;font-size:14px;line-height:22px;color:#4B5563;">
        Venció el plazo de tu evaluación 360° y ninguna de las personas que invitaste llegó a responder.
      </p>
      <p style="margin:0;font-size:14px;line-height:22px;color:#4B5563;">
        Si querés volver a intentarlo, escribinos y lo coordinamos.
      </p>
    </td></tr>`,
    'Tu evaluación 360°',
  );
}
