import { TIMER } from './protocolo.js';

/**
 * Guarda só instantes; o tempo decorrido é calculado na hora de mostrar.
 *
 * Os relógios do celular e do notebook podem divergir, então o instante de início nunca
 * é enviado. A apresentação manda o tempo decorrido e cada tela deduz o próprio início.
 */
export class Cronometro {
  inicio = null; // Date.now() do início, ou null se zerado
  pausas = 0; // total de ms em pausas já encerradas
  pausadoEm = null; // Date.now() do início da pausa atual, ou null

  get rodando() {
    return this.inicio !== null && this.pausadoEm === null;
  }

  decorrido(agora = Date.now()) {
    if (this.inicio === null) return 0;
    return Math.max(0, (this.pausadoEm ?? agora) - this.inicio - this.pausas);
  }

  aplicar(acao, agora = Date.now()) {
    if (acao === TIMER.ZERAR) {
      this.inicio = this.pausadoEm = null;
      this.pausas = 0;
    } else if (acao === TIMER.PAUSAR) {
      if (this.rodando) this.pausadoEm = agora;
    } else if (this.inicio === null) {
      this.inicio = agora;
    } else if (this.pausadoEm !== null) {
      this.pausas += agora - this.pausadoEm;
      this.pausadoEm = null;
    }
  }

  /** Estado atual como ação + decorrido, para enviar à outra tela. */
  estado() {
    const acao = this.rodando ? TIMER.INICIAR : this.inicio === null ? TIMER.ZERAR : TIMER.PAUSAR;
    return { acao, decorrido: this.decorrido() };
  }

  /** Adota o estado recebido da outra tela. */
  sincronizar({ acao, decorrido = 0 }, agora = Date.now()) {
    this.aplicar(TIMER.ZERAR);
    if (acao === TIMER.ZERAR) return;
    this.inicio = agora - decorrido;
    if (acao === TIMER.PAUSAR) this.pausadoEm = agora;
  }
}

export function formatarTempo(ms) {
  const s = Math.floor(ms / 1000);
  const dois = (n) => String(n).padStart(2, '0');
  const horas = Math.floor(s / 3600);
  const resto = `${dois(Math.floor(s / 60) % 60)}:${dois(s % 60)}`;
  return horas ? `${horas}:${resto}` : resto;
}
