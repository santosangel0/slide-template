// Mensagens trocadas entre o celular e a apresentação. Os dois lados só enviam o que
// estas funções criam e só aceitam o que `ler` valida.

export const TIPO = Object.freeze({
  NEXT: 'next',
  PREV: 'prev',
  SLIDE: 'slide',
  LASER: 'laser',
  TIMER: 'timer',
  GRAVAR: 'gravar',
});

export const TIMER = Object.freeze({ INICIAR: 'iniciar', PAUSAR: 'pausar', ZERAR: 'zerar' });
export const GRAVAR = Object.freeze({ INICIAR: 'iniciar', PARAR: 'parar' });

export const LASER_INTERVALO_MS = 50;

// Sem 0/O, 1/I/L, que se confundem na projeção.
const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const TAMANHO_CODIGO = 8;
const PREFIXO_PEER = 'apresentacao-remota-';

export function gerarCodigo() {
  // Descarta os bytes acima do maior múltiplo do alfabeto para não favorecer letras.
  const limite = 256 - (256 % ALFABETO.length);
  let codigo = '';
  while (codigo.length < TAMANHO_CODIGO) {
    const [byte] = crypto.getRandomValues(new Uint8Array(1));
    if (byte < limite) codigo += ALFABETO[byte % ALFABETO.length];
  }
  return codigo;
}

export const normalizarCodigo = (texto) => texto.toUpperCase().replace(/[^A-Z0-9]/g, '');
export const formatarCodigo = (codigo) => `${codigo.slice(0, 4)}-${codigo.slice(4)}`;
export const idDoPeer = (codigo) => PREFIXO_PEER + codigo;

/** slide-01, slide-02... O número começa em 1 e o slide de título conta. */
export const nomeDoSlide = (numero) => `slide-${String(numero).padStart(2, '0')}`;

export const mensagem = {
  next: () => ({ tipo: TIPO.NEXT }),
  prev: () => ({ tipo: TIPO.PREV }),
  /** `indice` começa em 1. */
  slide: (indice, total) => ({ tipo: TIPO.SLIDE, indice, total }),
  /** `mouse`: o ponto também interage com o slide. `clique`: clica nessa posição. */
  laser: (x, y, ativo, { mouse = false, clique = false } = {}) => ({ tipo: TIPO.LASER, x, y, ativo, mouse, clique }),
  /** O celular envia só a ação; a apresentação responde com o tempo decorrido (ms). */
  timer: (acao, decorrido) => ({ tipo: TIPO.TIMER, acao, ...(decorrido !== undefined && { decorrido }) }),
  gravar: (acao) => ({ tipo: TIPO.GRAVAR, acao }),
};

const entre0e1 = (n) => Number.isFinite(n) && n >= 0 && n <= 1;
const opcional = (v) => v === undefined || typeof v === 'boolean';
const inteiroPositivo = (n) => Number.isInteger(n) && n > 0;

const VALIDADORES = {
  [TIPO.NEXT]: () => true,
  [TIPO.PREV]: () => true,
  [TIPO.SLIDE]: (m) => inteiroPositivo(m.indice) && inteiroPositivo(m.total),
  [TIPO.LASER]: (m) => entre0e1(m.x) && entre0e1(m.y) && typeof m.ativo === 'boolean' && opcional(m.mouse) && opcional(m.clique),
  [TIPO.TIMER]: (m) =>
    Object.values(TIMER).includes(m.acao) &&
    (m.decorrido === undefined || (Number.isFinite(m.decorrido) && m.decorrido >= 0)),
  [TIPO.GRAVAR]: (m) => Object.values(GRAVAR).includes(m.acao),
};

/** Devolve a mensagem, se for válida, ou null. */
export function ler(dados) {
  if (typeof dados !== 'object' || dados === null) return null;
  if (!Object.hasOwn(VALIDADORES, dados.tipo)) return null;
  return VALIDADORES[dados.tipo](dados) ? dados : null;
}
