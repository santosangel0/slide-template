// Conexão PeerJS pelo broker público. Espera `window.Peer`, carregado por <script>.
import { gerarCodigo, idDoPeer, ler } from './protocolo.js';

const ESPERA_CONEXAO_MS = 15000;
const ESPERA_RELIGAR_MS = 3000;

/**
 * Lado do notebook. Gera um código novo a cada chamada e aceita um único celular.
 *
 * O primeiro celular a parear fica dono da sessão: ele pode reconectar, mas outro
 * aparelho é recusado mesmo que alguém tenha visto o código na projeção.
 */
export function criarSessao({ aoCodigo, aoConectar, aoDesconectar, aoReceber, aoErro }) {
  let dono = null;
  let atual = null;

  abrir();

  function abrir() {
    const codigo = gerarCodigo();
    const peer = new Peer(idDoPeer(codigo));
    let registrado = false;

    peer.on('open', () => {
      registrado = true;
      aoCodigo(codigo);
    });
    peer.on('connection', receber);
    // Sem o broker, a conexão em uso continua, mas o celular não conseguiria reconectar.
    peer.on('disconnected', () => {
      setTimeout(() => {
        if (!peer.destroyed && peer.disconnected) peer.reconnect();
      }, ESPERA_RELIGAR_MS);
    });
    peer.on('error', (erro) => {
      console.warn('PeerJS:', erro.type, erro.message);
      if (registrado) return;
      aoErro(erro);
      peer.destroy();
      setTimeout(abrir, ESPERA_RELIGAR_MS);
    });
  }

  function receber(conexao) {
    const id = conexao.metadata?.controle;
    conexao.on('open', () => {
      if (typeof id !== 'string' || (dono !== null && dono !== id)) {
        conexao.close();
        return;
      }
      dono = id;
      const anterior = atual;
      atual = conexao;
      anterior?.close();
      aoConectar();
    });
    conexao.on('data', (dados) => {
      const msg = conexao === atual && ler(dados);
      if (msg) aoReceber(msg);
    });
    conexao.on('close', () => {
      if (conexao !== atual) return;
      atual = null;
      aoDesconectar();
    });
    conexao.on('error', (erro) => console.warn('Conexão:', erro.type, erro.message));
  }

  return {
    enviar(msg) {
      if (atual?.open) atual.send(msg);
    },
  };
}

/** Identifica este celular; sobrevive a recarregar a página, mas não a fechar a aba. */
function idDoControle() {
  let id = sessionStorage.getItem('controle-id');
  if (!id) {
    id = crypto.randomUUID();
    sessionStorage.setItem('controle-id', id);
  }
  return id;
}

/**
 * Lado do celular. Depois do primeiro pareamento, reconecta sozinho até `encerrar()`.
 * aoEstado recebe 'conectando', 'conectado', 'reconectando' ou 'falhou' (com o motivo).
 */
export function parear(codigo, { aoEstado, aoReceber }) {
  let peer = null;
  let conexao = null;
  let pareado = false;
  let conectado = false;
  let encerrado = false;
  let relogio = null;

  tentar();
  document.addEventListener('visibilitychange', aoVoltar);

  function tentar() {
    clearTimeout(relogio);
    peer?.destroy();
    conectado = false;
    aoEstado(pareado ? 'reconectando' : 'conectando');

    const deste = (peer = new Peer());
    // Eventos de uma tentativa antiga não podem mexer na atual.
    const seAtual = (fn) => (...args) => {
      if (!encerrado && peer === deste) fn(...args);
    };
    relogio = setTimeout(seAtual(() => falhar('A apresentação não respondeu.')), ESPERA_CONEXAO_MS);

    peer.on('open', seAtual(() => {
      const nova = deste.connect(idDoPeer(codigo), {
        reliable: true,
        serialization: 'json',
        metadata: { controle: idDoControle() },
      });
      conexao = nova;
      nova.on('data', seAtual((dados) => {
        const msg = ler(dados);
        if (!msg) return;
        // Só conta como pareado ao receber algo: uma conexão recusada também chega a abrir.
        if (!conectado) {
          conectado = pareado = true;
          clearTimeout(relogio);
          aoEstado('conectado');
        }
        aoReceber(msg);
      }));
      nova.on('close', seAtual(() => falhar('Outro celular já controla esta apresentação.')));
      nova.on('error', seAtual(() => falhar('Não foi possível abrir a conexão entre os aparelhos.')));
    }));
    peer.on('error', seAtual((erro) => {
      if (conectado) return; // a conexão direta não depende do broker
      falhar(
        erro.type === 'peer-unavailable'
          ? 'Código não encontrado. Confira o código na tela.'
          : 'Sem acesso ao serviço de pareamento. Verifique a internet.',
      );
    }));
  }

  function falhar(motivo) {
    clearTimeout(relogio);
    conectado = false;
    if (pareado) {
      aoEstado('reconectando');
      relogio = setTimeout(() => !encerrado && tentar(), ESPERA_RELIGAR_MS);
    } else {
      encerrar();
      aoEstado('falhou', motivo);
    }
  }

  // O Android congela a aba em segundo plano; ao voltar, a conexão pode ter caído.
  function aoVoltar() {
    if (document.visibilityState === 'visible' && pareado && conectado && !conexao?.open) tentar();
  }

  function encerrar() {
    encerrado = true;
    clearTimeout(relogio);
    document.removeEventListener('visibilitychange', aoVoltar);
    peer?.destroy();
  }

  return {
    encerrar,
    enviar(msg) {
      if (!conectado || !conexao?.open) return false;
      conexao.send(msg);
      return true;
    },
  };
}
