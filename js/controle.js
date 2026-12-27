// Página do celular: liga a interface de controle.html aos módulos.
import {
  GRAVAR, LASER_INTERVALO_MS, TAMANHO_CODIGO, TIMER, TIPO, mensagem, nomeDoSlide, normalizarCodigo,
} from './protocolo.js';
import { parear } from './sessao.js';
import { Cronometro, formatarTempo } from './cronometro.js';
import { Roteiro, gravarNoGitHub } from './roteiro.js';
import {
  diaLocal, entrarNoGoogle, enviarAoDrive, iniciarGravacao, temAcessoGoogle, transcrever,
} from './gravacao.js';

const $ = (id) => document.getElementById(id);
const mensagemDe = (erro) =>
  erro instanceof TypeError ? 'Sem conexão com a internet, ou o serviço não respondeu.' : erro.message;

const roteiro = new Roteiro();
const cronometro = new Cronometro();
let sessao = null;
let conectado = false;
let slide = null; // número do slide atual, a partir de 1
let modo = 'apresentar';

/* ---------- Configuração (localStorage) ---------- */

const CAMPOS = ['google-client-id', 'groq-chave', 'github-token', 'github-repositorio'];
const config = (campo) => localStorage.getItem(`controle.${campo}`) ?? '';

/** usuario.github.io/repo/ → usuario/repo */
function repositorioDaPagina() {
  const dono = /^([^.]+)\.github\.io$/.exec(location.hostname)?.[1];
  if (!dono) return '';
  const partes = location.pathname.split('/').filter(Boolean);
  return `${dono}/${partes.length > 1 ? partes[0] : location.hostname}`;
}

for (const botao of document.querySelectorAll('.abrir-config')) {
  botao.addEventListener('click', () => {
    for (const campo of CAMPOS) $(campo).value = config(campo);
    $('github-repositorio').value ||= repositorioDaPagina();
    $('config').showModal();
  });
}
$('form-config').addEventListener('submit', (e) => {
  if (e.submitter?.value !== 'salvar') return;
  for (const campo of CAMPOS) {
    const valor = $(campo).value.trim();
    if (valor) localStorage.setItem(`controle.${campo}`, valor);
    else localStorage.removeItem(`controle.${campo}`);
  }
});

/* ---------- Tela acesa ---------- */

let trava = null;
let querTelaAcesa = false;

async function manterTelaAcesa() {
  querTelaAcesa = true;
  if (trava && !trava.released) return;
  try {
    trava = await navigator.wakeLock.request('screen');
  } catch (erro) {
    console.warn('Wake Lock:', erro);
  }
}
// O sistema solta a trava quando a aba sai da frente.
document.addEventListener('visibilitychange', () => {
  if (querTelaAcesa && document.visibilityState === 'visible') manterTelaAcesa();
});

/* ---------- Pareamento ---------- */

$('form-codigo').addEventListener('submit', async (e) => {
  e.preventDefault();
  const codigo = normalizarCodigo($('codigo').value);
  if (codigo.length !== TAMANHO_CODIGO) {
    $('erro-codigo').textContent = `O código tem ${TAMANHO_CODIGO} caracteres.`;
    return;
  }
  $('erro-codigo').textContent = '';
  $('conectar').disabled = true;
  $('conectar').textContent = 'Conectando…';
  manterTelaAcesa();
  try {
    // A apresentação só começa com o roteiro na memória.
    if (!roteiro.carregado) await roteiro.carregar();
  } catch (erro) {
    falhouAoConectar(mensagemDe(erro));
    return;
  }
  sessao = parear(codigo, { aoEstado, aoReceber });
});

function falhouAoConectar(motivo) {
  $('erro-codigo').textContent = motivo;
  $('conectar').disabled = false;
  $('conectar').textContent = 'Conectar';
}

function aoEstado(estado, motivo) {
  conectado = estado === 'conectado';
  if (estado === 'falhou') return falhouAoConectar(motivo);
  if (conectado) {
    $('entrada').hidden = true;
    $('controle').hidden = false;
    // Se a conexão caiu durante a gravação, a apresentação apagou o aviso.
    if (gravacao) sessao.enviar(mensagem.gravar(GRAVAR.INICIAR));
  }
  $('conexao').textContent = conectado ? 'Conectado' : 'Reconectando…';
  $('conexao').classList.toggle('caiu', !conectado);
  $('trocar-codigo').hidden = conectado;
  for (const id of ['anterior', 'proximo', 'timer-alternar', 'timer-zerar']) $(id).disabled = !conectado;
  mostrarTempo();
}

// Recarregar a apresentação gera outro código; o antigo não volta a funcionar.
$('trocar-codigo').addEventListener('click', () => {
  sessao.encerrar();
  history.replaceState(null, '', location.pathname);
  $('codigo').value = '';
  falhouAoConectar('');
  $('controle').hidden = true;
  $('entrada').hidden = false;
  $('codigo').focus();
});

function aoReceber(msg) {
  if (msg.tipo === TIPO.SLIDE) {
    const mudou = msg.indice !== slide;
    slide = msg.indice;
    $('slide').textContent = `${msg.indice} / ${msg.total}`;
    if (mudou) {
      // Cada gravação pertence a um slide: mudar de slide encerra a atual.
      gravacao?.parar();
      cursor = null; // a apresentação esconde o ponto ao mudar de slide
      mostrarRoteiro();
      mostrarEnsaio();
    }
  } else if (msg.tipo === TIPO.TIMER) {
    cronometro.sincronizar(msg);
    mostrarTempo();
  }
}

/* ---------- Slides e cronômetro ---------- */

$('anterior').addEventListener('click', () => sessao.enviar(mensagem.prev()));
$('proximo').addEventListener('click', () => sessao.enviar(mensagem.next()));

$('timer-alternar').addEventListener('click', () =>
  sessao.enviar(mensagem.timer(cronometro.rodando ? TIMER.PAUSAR : TIMER.INICIAR)));
$('timer-zerar').addEventListener('click', () => sessao.enviar(mensagem.timer(TIMER.ZERAR)));

function mostrarTempo() {
  $('tempo').textContent = formatarTempo(cronometro.decorrido());
  $('timer-alternar').textContent = cronometro.rodando ? 'Pausar' : 'Iniciar';
  // Zerar só aparece com o tempo pausado, para não ser tocado por engano.
  $('timer-zerar').hidden = cronometro.rodando || cronometro.inicio === null;
  if (gravacao) $('gravar').textContent = `Parar gravação · ${formatarTempo(Date.now() - gravacao.inicio)}`;
}
setInterval(mostrarTempo, 250);

/* ---------- Laser ---------- */

const touchpad = $('touchpad');
let ultimoEnvio = 0;
let envioPendente = null;
let posicao = null; // enquanto o dedo move o ponto
let laserMouse = false; // modo "Mouse": o ponto interage com o slide e fica no lugar ao soltar
let cursor = null; // última posição no modo "Mouse"
let toque = null; // início do toque atual no modo "Mouse"

const TOQUE_MOVIMENTO_PX = 8;
const TOQUE_DURACAO_MS = 400;

function enviarLaser() {
  clearTimeout(envioPendente);
  envioPendente = null;
  ultimoEnvio = performance.now();
  sessao.enviar(mensagem.laser(posicao.x, posicao.y, true, { mouse: laserMouse }));
}

function moverLaser(nova) {
  posicao = nova;
  const falta = LASER_INTERVALO_MS - (performance.now() - ultimoEnvio);
  if (falta <= 0) enviarLaser();
  // Garante que a última posição chegue mesmo se o dedo parar dentro do intervalo.
  else envioPendente ??= setTimeout(enviarLaser, falta);
}

function soltarLaser() {
  if (!posicao) return;
  clearTimeout(envioPendente);
  envioPendente = null;
  sessao.enviar(mensagem.laser(posicao.x, posicao.y, false));
  posicao = null;
}

function posicaoDoDedo(e) {
  const area = touchpad.getBoundingClientRect();
  const limitar = (n) => Math.min(1, Math.max(0, n));
  return {
    x: limitar((e.clientX - area.left) / area.width),
    y: limitar((e.clientY - area.top) / area.height),
  };
}

touchpad.addEventListener('pointerdown', (e) => {
  if (!e.isPrimary) return;
  touchpad.setPointerCapture(e.pointerId);
  // No modo "Mouse", espera para saber se é um toque (clique) ou um arrasto.
  if (laserMouse) toque = { x: e.clientX, y: e.clientY, inicio: performance.now() };
  else moverLaser(posicaoDoDedo(e));
});
touchpad.addEventListener('pointermove', (e) => {
  if (!e.isPrimary) return;
  const arrastou = toque && Math.hypot(e.clientX - toque.x, e.clientY - toque.y) > TOQUE_MOVIMENTO_PX;
  if (posicao || arrastou) moverLaser(posicaoDoDedo(e));
});
touchpad.addEventListener('pointerup', (e) => {
  if (!e.isPrimary) return;
  if (!toque) return soltarLaser();
  if (posicao) pousarCursor();
  else if (performance.now() - toque.inicio < TOQUE_DURACAO_MS) {
    // O clique vale onde o cursor está, não embaixo do dedo, que não enxerga o slide.
    cursor ??= posicaoDoDedo(e);
    sessao.enviar(mensagem.laser(cursor.x, cursor.y, true, { mouse: true, clique: true }));
  }
  toque = null;
});
touchpad.addEventListener('pointercancel', (e) => {
  if (!e.isPrimary) return;
  if (!toque) return soltarLaser();
  if (posicao) pousarCursor();
  toque = null;
});

/** Fim do arrasto no modo "Mouse": o cursor fica onde está. */
function pousarCursor() {
  if (envioPendente) enviarLaser();
  cursor = posicao;
  posicao = null;
}

for (const botao of document.querySelectorAll('[name=laser]')) {
  botao.addEventListener('change', () => {
    laserMouse = botao.value === 'mouse';
    cursor = null;
    $('dica-laser').textContent = laserMouse ? 'Arraste para mover, toque para clicar' : 'Arraste para apontar';
    sessao.enviar(mensagem.laser(0.5, 0.5, false));
  });
}

/* ---------- Roteiro ---------- */

let fonte = Number(localStorage.getItem('controle.fonte')) || 26;

function mudarFonte(passo) {
  fonte = Math.min(56, Math.max(16, fonte + passo));
  localStorage.setItem('controle.fonte', fonte);
  $('roteiro').style.fontSize = `${fonte}px`;
}
mudarFonte(0);
$('fonte-menor').addEventListener('click', () => mudarFonte(-2));
$('fonte-maior').addEventListener('click', () => mudarFonte(2));

function mostrarRoteiro() {
  const texto = slide === null ? '' : roteiro.texto(slide);
  $('roteiro').textContent = texto || 'Este slide ainda não tem roteiro aprovado.';
  $('roteiro').classList.toggle('vazio', !texto);
  $('roteiro').scrollTop = 0;
}

async function recarregarRoteiro() {
  $('recarregar').disabled = true;
  $('recarregar').textContent = 'Recarregando…';
  try {
    await roteiro.carregar();
    mostrarRoteiro();
    $('recarregar').textContent = 'Roteiro atualizado';
  } catch (erro) {
    // O roteiro anterior continua na tela.
    console.warn(erro);
    $('recarregar').textContent = 'Falhou. Tentar de novo';
  }
  $('recarregar').disabled = false;
  setTimeout(() => ($('recarregar').textContent = 'Recarregar roteiro'), 3000);
}
$('recarregar').addEventListener('click', recarregarRoteiro);
roteiro.carregar().catch((erro) => console.warn(erro)); // se falhar, tenta de novo ao conectar

/* ---------- Ensaio ---------- */

let gravacao = null; // { numero, inicio, parar }
let abrindoMicrofone = false;
const ensaios = new Map(); // número do slide → ensaio mais recente

const ROTULOS = { audio: 'Áudio no Drive', transcricao: 'Transcrição', texto: 'Texto no Drive' };
const ESTADOS = { espera: 'aguardando', andamento: 'enviando…', ok: 'pronto', erro: 'falhou' };

for (const botao of document.querySelectorAll('[name=modo]')) {
  botao.addEventListener('change', () => {
    modo = botao.value;
    $('painel-apresentar').hidden = modo !== 'apresentar';
    $('painel-ensaiar').hidden = modo !== 'ensaiar';
    if (modo !== 'ensaiar') gravacao?.parar();
    mostrarEnsaio();
  });
}

$('gravar').addEventListener('click', async () => {
  if (gravacao) return gravacao.parar();
  if (abrindoMicrofone || slide === null) return;
  const numero = slide;
  const anterior = ensaios.get(numero);
  if (anterior?.transcricao && !anterior.aprovado && !confirm('Descartar a transcrição não aprovada e gravar de novo?')) {
    return;
  }
  abrindoMicrofone = true;
  $('erro-gravar').textContent = '';
  manterTelaAcesa();
  try {
    const gravador = await iniciarGravacao((audio) => {
      gravacao = null;
      sessao.enviar(mensagem.gravar(GRAVAR.PARAR));
      novoEnsaio(numero, audio);
    });
    gravacao = { numero, inicio: Date.now(), parar: gravador.parar };
    sessao.enviar(mensagem.gravar(GRAVAR.INICIAR));
    // O slide ou o modo pode ter mudado enquanto o Android pedia a permissão do microfone.
    if (slide !== numero || modo !== 'ensaiar') gravacao.parar();
  } catch (erro) {
    $('erro-gravar').textContent = mensagemDe(erro);
  }
  abrindoMicrofone = false;
  mostrarEnsaio();
});

function novoEnsaio(numero, audio) {
  const ensaio = {
    numero,
    audio,
    dia: diaLocal(),
    transcricao: '',
    etapas: { audio: 'espera', transcricao: 'espera', texto: 'espera' },
    erros: {},
    aprovando: false,
    aprovado: false,
  };
  ensaios.set(numero, ensaio);
  processar(ensaio);
}

async function etapa(ensaio, nome, tarefa) {
  if (ensaio.etapas[nome] === 'ok' || ensaio.etapas[nome] === 'andamento') return;
  ensaio.etapas[nome] = 'andamento';
  delete ensaio.erros[nome];
  mostrarEnsaio();
  try {
    await tarefa();
    ensaio.etapas[nome] = 'ok';
  } catch (erro) {
    ensaio.etapas[nome] = 'erro';
    ensaio.erros[nome] = mensagemDe(erro);
  }
  mostrarEnsaio();
}

/** Executa as etapas que faltam. Drive e Groq não dependem um do outro. */
async function processar(ensaio) {
  const { numero, dia, audio } = ensaio;
  const nome = nomeDoSlide(numero);
  await Promise.all([
    etapa(ensaio, 'audio', () => enviarAoDrive({ dia, nome: `${nome}.webm`, blob: audio })),
    etapa(ensaio, 'transcricao', async () => {
      ensaio.transcricao = await transcrever({ chave: config('groq-chave'), numero, audio });
      if (ensaios.get(slide) === ensaio) $('transcricao').value = ensaio.transcricao;
    }),
  ]);
  // Se o slide foi regravado nesse meio-tempo, o texto antigo não pode cobrir o novo.
  if (ensaio.etapas.transcricao !== 'ok' || ensaios.get(numero) !== ensaio) return;
  await etapa(ensaio, 'texto', () =>
    enviarAoDrive({ dia, nome: `${nome}.txt`, blob: new Blob([ensaio.transcricao], { type: 'text/plain' }) }));
}

const temErro = (ensaio) => Object.values(ensaio.etapas).includes('erro');

$('tentar').addEventListener('click', async () => {
  const ensaio = ensaios.get(slide);
  try {
    // Direto do toque: depois de outra espera, o Chrome bloquearia o popup.
    if (!temAcessoGoogle()) await entrarNoGoogle(config('google-client-id'));
  } catch (erro) {
    $('erro-gravar').textContent = mensagemDe(erro);
  }
  mostrarGoogle();
  processar(ensaio);
});

$('entrar-google').addEventListener('click', async () => {
  $('erro-gravar').textContent = '';
  try {
    await entrarNoGoogle(config('google-client-id'));
  } catch (erro) {
    $('erro-gravar').textContent = mensagemDe(erro);
  }
  mostrarGoogle();
});

$('transcricao').addEventListener('input', () => {
  const ensaio = ensaios.get(slide);
  ensaio.transcricao = $('transcricao').value;
  ensaio.aprovado = false;
  mostrarEnsaio();
});

$('aprovar').addEventListener('click', async () => {
  const ensaio = ensaios.get(slide);
  const texto = ensaio.transcricao.trim();
  const token = config('github-token');
  const repositorio = config('github-repositorio') || repositorioDaPagina();
  ensaio.erros.aprovar = '';
  if (!token || !/^[\w.-]+\/[\w.-]+$/.test(repositorio)) {
    ensaio.erros.aprovar = 'Preencha o token e o repositório (usuario/repositorio) na configuração.';
    return mostrarEnsaio();
  }
  ensaio.aprovando = true;
  mostrarEnsaio();
  try {
    await gravarNoGitHub({ token, repositorio, numero: ensaio.numero, texto });
    ensaio.aprovado = true;
    roteiro.definir(ensaio.numero, texto);
    if (slide === ensaio.numero) mostrarRoteiro();
  } catch (erro) {
    ensaio.erros.aprovar = mensagemDe(erro);
  }
  ensaio.aprovando = false;
  mostrarEnsaio();
});

function mostrarGoogle() {
  $('entrar-google').hidden = temAcessoGoogle();
}

function mostrarEnsaio() {
  mostrarGoogle();
  $('gravar').classList.toggle('gravando', gravacao !== null);
  if (!gravacao) $('gravar').textContent = 'Gravar a fala deste slide';

  const ensaio = ensaios.get(slide);
  $('ensaio').hidden = !ensaio;
  if (!ensaio) return;

  $('etapas').replaceChildren(
    ...Object.entries(ensaio.etapas).map(([nome, estado]) => {
      const item = document.createElement('li');
      item.className = estado;
      item.textContent = `${ROTULOS[nome]}: ${ensaio.erros[nome] ?? ESTADOS[estado]}`;
      return item;
    }),
  );
  $('tentar').hidden = !temErro(ensaio);

  const transcrito = ensaio.etapas.transcricao === 'ok';
  $('revisao').hidden = !transcrito;
  if (document.activeElement !== $('transcricao')) $('transcricao').value = ensaio.transcricao;
  $('transcricao').readOnly = ensaio.aprovando;
  $('aprovar').disabled = ensaio.aprovando || ensaio.aprovado || !ensaio.transcricao.trim();
  $('aprovar').textContent = ensaio.aprovando ? 'Gravando no GitHub…' : ensaio.aprovado ? 'Aprovado' : 'Aprovar roteiro';
  $('aviso-aprovar').textContent =
    ensaio.erros.aprovar || (ensaio.aprovado ? 'O site publicado mostra o novo texto em 1 a 2 minutos.' : '');
}

window.addEventListener('beforeunload', (e) => {
  const pendente = [...ensaios.values()].some(
    (x) => Object.values(x.etapas).some((estado) => estado !== 'ok') || !x.aprovado,
  );
  if (gravacao || pendente) e.preventDefault();
});

/* ---------- Entrada pelo QR code ---------- */

// O código continua no endereço: se o Android recarregar a aba, ela reconecta sozinha.
const codigoDoQr = new URLSearchParams(location.hash.slice(1)).get('codigo');
if (codigoDoQr) {
  $('codigo').value = codigoDoQr;
  $('form-codigo').requestSubmit();
}
