// Gravação da fala, envio ao Google Drive e transcrição pela Groq.
import { nomeDoSlide } from './protocolo.js';

const FORMATO = 'audio/webm;codecs=opus';
const LIMITE_GROQ = 25 * 1024 * 1024; // plano gratuito; conferido em dezembro de 2026
const MODELO_GROQ = 'whisper-large-v3';
const ESCOPO_DRIVE = 'https://www.googleapis.com/auth/drive.file';
const PASTA_RAIZ = 'apresentacao-ensaios';

/* ---------- Microfone ---------- */

/** Começa a gravar. `aoTerminar` recebe o Blob quando a gravação para, por qualquer motivo. */
export async function iniciarGravacao(aoTerminar) {
  if (!window.MediaRecorder?.isTypeSupported(FORMATO)) {
    throw new Error('Este navegador não grava em webm/opus. Use o Chrome para Android.');
  }
  let fluxo;
  try {
    fluxo = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (erro) {
    throw new Error(
      erro.name === 'NotAllowedError'
        ? 'O microfone está bloqueado. Libere o acesso nas permissões do site.'
        : 'Não foi possível abrir o microfone.',
    );
  }
  const gravador = new MediaRecorder(fluxo, { mimeType: FORMATO, audioBitsPerSecond: 32000 });
  const partes = [];
  gravador.addEventListener('dataavailable', (e) => e.data.size && partes.push(e.data));
  gravador.addEventListener('stop', () => {
    fluxo.getTracks().forEach((faixa) => faixa.stop());
    aoTerminar(new Blob(partes, { type: 'audio/webm' }));
  });
  gravador.start(1000);
  return {
    parar() {
      if (gravador.state !== 'inactive') gravador.stop();
    },
  };
}

/* ---------- Google Drive ---------- */

let acesso = null; // { token, expira }: só em memória, dura cerca de 1 hora

export const temAcessoGoogle = () => acesso !== null && Date.now() < acesso.expira - 60000;

/** Abre o login do Google. Precisa ser chamada direto de um toque, senão o popup é bloqueado. */
export function entrarNoGoogle(clientId) {
  return new Promise((resolve, reject) => {
    const oauth2 = window.google?.accounts?.oauth2;
    if (!clientId) return reject(new Error('Preencha o ID do cliente OAuth na configuração.'));
    if (!oauth2) return reject(new Error('O login do Google não carregou. Verifique a internet e recarregue.'));
    oauth2
      .initTokenClient({
        client_id: clientId,
        scope: ESCOPO_DRIVE,
        callback(resposta) {
          if (resposta.error || !oauth2.hasGrantedAllScopes(resposta, ESCOPO_DRIVE)) {
            return reject(new Error('O acesso ao Google Drive não foi autorizado.'));
          }
          acesso = { token: resposta.access_token, expira: Date.now() + resposta.expires_in * 1000 };
          resolve();
        },
        error_callback: () => reject(new Error('O login do Google foi fechado antes de terminar.')),
      })
      .requestAccessToken({ prompt: '' });
  });
}

async function drive(url, opcoes = {}) {
  if (!temAcessoGoogle()) throw new Error('Entre no Google para enviar ao Drive.');
  const resposta = await fetch(url, {
    ...opcoes,
    headers: { Authorization: `Bearer ${acesso.token}`, ...opcoes.headers },
  });
  if (resposta.status === 401) {
    acesso = null;
    throw new Error('O login do Google expirou. Entre de novo.');
  }
  if (!resposta.ok) throw new Error(`O Google Drive respondeu com erro ${resposta.status}.`);
  return resposta;
}

const API_DRIVE = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD_DRIVE = 'https://www.googleapis.com/upload/drive/v3/files';
const MIME_PASTA = 'application/vnd.google-apps.folder';

async function buscar(nome, pai, filtro = '') {
  const q = `name = '${nome}' and '${pai}' in parents and trashed = false${filtro}`;
  const resposta = await drive(`${API_DRIVE}?${new URLSearchParams({ q, fields: 'files(id)', pageSize: '1' })}`);
  return (await resposta.json()).files[0]?.id;
}

async function abrirPasta(nome, pai) {
  const existente = await buscar(nome, pai, ` and mimeType = '${MIME_PASTA}'`);
  if (existente) return existente;
  const resposta = await drive(`${API_DRIVE}?fields=id`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: nome, mimeType: MIME_PASTA, parents: [pai] }),
  });
  return (await resposta.json()).id;
}

async function enviar({ dia, nome, blob }) {
  const pasta = await abrirPasta(dia, await abrirPasta(PASTA_RAIZ, 'root'));
  // Regravar o slide no mesmo dia substitui o arquivo; o Drive guarda a versão anterior.
  const existente = await buscar(nome, pasta);
  const inicio = await drive(`${UPLOAD_DRIVE}${existente ? `/${existente}` : ''}?uploadType=resumable&fields=id`, {
    method: existente ? 'PATCH' : 'POST',
    headers: {
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Type': blob.type,
      'X-Upload-Content-Length': String(blob.size),
    },
    body: JSON.stringify(existente ? {} : { name: nome, mimeType: blob.type, parents: [pasta] }),
  });
  await drive(inicio.headers.get('Location'), {
    method: 'PUT',
    headers: { 'Content-Type': blob.type },
    body: blob,
  });
}

// Um envio por vez: em paralelo, dois envios criariam pastas ou arquivos duplicados.
let fila = Promise.resolve();

/** `arquivo`: { dia: 'AAAA-MM-DD', nome, blob } */
export function enviarAoDrive(arquivo) {
  const envio = fila.then(() => enviar(arquivo));
  fila = envio.catch(() => {});
  return envio;
}

/** Data local (toISOString usaria UTC e trocaria o dia à noite no Brasil). */
export function diaLocal(data = new Date()) {
  const dois = (n) => String(n).padStart(2, '0');
  return `${data.getFullYear()}-${dois(data.getMonth() + 1)}-${dois(data.getDate())}`;
}

/* ---------- Groq ---------- */

export async function transcrever({ chave, numero, audio }) {
  if (!chave) throw new Error('Preencha a chave da Groq na configuração.');
  if (audio.size > LIMITE_GROQ) throw new Error('O áudio passa de 25 MB, o limite da Groq.');
  const corpo = new FormData();
  corpo.append('file', audio, `${nomeDoSlide(numero)}.webm`);
  corpo.append('model', MODELO_GROQ);
  corpo.append('language', 'pt');
  corpo.append('response_format', 'json');
  corpo.append('temperature', '0');
  const resposta = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${chave}` },
    body: corpo,
  });
  if (resposta.status === 401) throw new Error('A Groq recusou a chave. Confira a configuração.');
  if (resposta.status === 429) throw new Error('A cota da Groq acabou por enquanto. Tente de novo mais tarde.');
  if (!resposta.ok) throw new Error(`A Groq respondeu com erro ${resposta.status}.`);
  return (await resposta.json()).text.trim();
}
