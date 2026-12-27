// Roteiro aprovado: leitura do roteiro.json publicado e gravação de slide-NN.md no GitHub.
import { nomeDoSlide } from './protocolo.js';

export class Roteiro {
  slides = null;

  get carregado() {
    return this.slides !== null;
  }

  async carregar() {
    const resposta = await fetch('roteiro.json', { cache: 'no-store' });
    if (!resposta.ok) throw new Error(`Não foi possível carregar o roteiro (${resposta.status}).`);
    const { slides } = await resposta.json();
    if (typeof slides !== 'object' || slides === null) throw new Error('roteiro.json está em um formato inesperado.');
    this.slides = slides;
  }

  texto(numero) {
    return this.slides?.[numero] ?? '';
  }

  /** Mostra já o texto aprovado, antes de a publicação terminar. */
  definir(numero, texto) {
    this.slides = { ...this.slides, [numero]: texto };
  }
}

function base64Utf8(texto) {
  let binario = '';
  for (const byte of new TextEncoder().encode(texto)) binario += String.fromCharCode(byte);
  return btoa(binario);
}

const ERROS_GITHUB = {
  401: 'O GitHub recusou o token. Confira se ele está correto e no prazo.',
  403: 'O token do GitHub não tem permissão de escrita em conteúdo.',
  404: 'Repositório não encontrado, ou o token não tem acesso a ele.',
};

/** Cria ou atualiza roteiro/slide-NN.md na branch padrão do repositório. */
export async function gravarNoGitHub({ token, repositorio, numero, texto }) {
  const arquivo = `roteiro/${nomeDoSlide(numero)}.md`;
  const url = `https://api.github.com/repos/${repositorio}/contents/${arquivo}`;
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };

  for (let tentativa = 1; ; tentativa++) {
    // Sem no-store, o navegador pode devolver um sha antigo do cache.
    const atual = await fetch(url, { headers, cache: 'no-store' });
    if (!atual.ok && atual.status !== 404) throw erroDoGitHub(atual.status);
    const sha = atual.ok ? (await atual.json()).sha : undefined;

    const resposta = await fetch(url, {
      method: 'PUT',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: `Aprovar roteiro do ${nomeDoSlide(numero)}`,
        content: base64Utf8(texto.trim() + '\n'),
        ...(sha && { sha }),
      }),
    });
    if (resposta.ok) return;
    // 409: outro commit entrou entre a leitura do sha e a gravação.
    if (resposta.status !== 409 || tentativa === 3) throw erroDoGitHub(resposta.status);
  }
}

const erroDoGitHub = (status) => new Error(ERROS_GITHUB[status] ?? `O GitHub respondeu com erro ${status}.`);
