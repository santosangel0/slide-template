// Liga a apresentação (Reveal) à sessão de controle remoto.
import { GRAVAR, TIPO, formatarCodigo, mensagem } from './protocolo.js';
import { criarSessao } from './sessao.js';
import { Cronometro, formatarTempo } from './cronometro.js';
import { criarCursor } from './cursor.js';
import { LaserPlugin } from './laser-plugin.js';

// A visão do apresentador e o modo de impressão carregam o deck de novo; só o principal pareia.
const principal = window.self === window.top && !/[?&](print-pdf|receiver|view=print)/.test(location.search);
if (principal) iniciar();

function iniciar() {
  const Reveal = window.Reveal;
  Reveal.registerPlugin(LaserPlugin());
  const laser = () => Reveal.getPlugin('laser');
  const cursor = criarCursor(Reveal.getSlidesElement());

  function esconderLaser() {
    laser()?.esconder();
    cursor.sair();
  }

  const tela = montarTela();
  const cronometro = new Cronometro();

  const sessao = criarSessao({
    aoCodigo(codigo) {
      tela.codigo.textContent = formatarCodigo(codigo);
      mostrarQr(tela.qr, enderecoDoControle(codigo));
      tela.aviso.textContent = '';
    },
    aoErro() {
      tela.aviso.textContent = 'Sem acesso ao serviço de pareamento. Tentando de novo…';
    },
    aoConectar() {
      tela.painel.hidden = true;
      enviarSlide();
      enviarTimer();
    },
    aoDesconectar() {
      esconderLaser();
      tela.gravando.hidden = true;
    },
    aoReceber(msg) {
      switch (msg.tipo) {
        case TIPO.NEXT:
          Reveal.next();
          break;
        case TIPO.PREV:
          Reveal.prev();
          break;
        case TIPO.LASER:
          if (!msg.ativo) {
            esconderLaser();
            break;
          }
          laser()?.mover(msg.x, msg.y, msg.mouse);
          if (msg.clique) {
            laser()?.piscar();
            cursor.clicar(msg.x, msg.y);
          } else if (msg.mouse) {
            cursor.mover(msg.x, msg.y);
          }
          break;
        case TIPO.TIMER:
          cronometro.aplicar(msg.acao);
          mostrarTempo();
          enviarTimer();
          break;
        case TIPO.GRAVAR:
          tela.gravando.hidden = msg.acao !== GRAVAR.INICIAR;
          break;
      }
    },
  });

  function enviarSlide() {
    const slides = [...Reveal.getSlidesElement().querySelectorAll('section:not(.stack)')];
    const indice = slides.indexOf(Reveal.getCurrentSlide()) + 1;
    if (indice) sessao.enviar(mensagem.slide(indice, slides.length));
  }

  function enviarTimer() {
    const { acao, decorrido } = cronometro.estado();
    sessao.enviar(mensagem.timer(acao, decorrido));
  }

  function mostrarTempo() {
    tela.tempo.hidden = cronometro.inicio === null;
    tela.tempo.textContent = formatarTempo(cronometro.decorrido());
  }

  Reveal.on('ready', enviarSlide);
  Reveal.on('slidechanged', () => {
    esconderLaser();
    enviarSlide();
  });
  Reveal.addKeyBinding({ keyCode: 67, key: 'C', description: 'Mostrar ou ocultar o código do controle' }, () => {
    tela.painel.hidden = !tela.painel.hidden;
  });
  setInterval(mostrarTempo, 250);
}

function enderecoDoControle(codigo) {
  const endereco = new URL('controle.html', location.href);
  // Depois do #, o código não é enviado ao servidor do site.
  if (codigo) endereco.hash = `codigo=${codigo}`;
  return endereco;
}

function mostrarQr(destino, endereco) {
  // Sem a biblioteca, ainda dá para digitar o código.
  if (!window.qrcode) return;
  const qr = window.qrcode(0, 'M');
  qr.addData(endereco.href);
  qr.make();
  destino.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 16, scalable: true });
  destino.hidden = false;
}

function montarTela() {
  const estilo = document.createElement('style');
  estilo.textContent = `
    .cr-painel, .cr-tempo, .cr-gravando { position: fixed; z-index: 50; font-family: system-ui, sans-serif; }
    .cr-painel[hidden], .cr-tempo[hidden], .cr-gravando[hidden] { display: none; }
    .cr-painel { right: 24px; top: 24px; padding: 16px 22px; border-radius: 10px; background: #16181d; color: #f4f4f2; }
    .cr-painel p { margin: 0; font-size: 16px; line-height: 1.5; }
    .cr-painel .cr-codigo { font: 600 40px/1.3 ui-monospace, Consolas, monospace; letter-spacing: .06em; }
    .cr-qr { width: 230px; margin: 12px auto 0; border-radius: 6px; overflow: hidden; background: #fff; }
    .cr-qr[hidden] { display: none; }
    .cr-qr svg { display: block; width: 100%; height: auto; }
    .cr-tempo { left: 64px; bottom: 12px; font-size: 20px; font-variant-numeric: tabular-nums; opacity: .65; }
    .cr-gravando { left: 20px; top: 16px; font-size: 16px; color: #c41414; }`;
  document.head.append(estilo);

  const criar = (tag, classe, texto = '') => {
    const el = document.createElement(tag);
    el.className = classe;
    el.textContent = texto;
    return el;
  };
  const endereco = enderecoDoControle();

  const painel = criar('aside', 'cr-painel');
  const codigo = criar('p', 'cr-codigo', '····-····');
  const aviso = criar('p', 'cr-aviso');
  const qr = criar('div', 'cr-qr');
  qr.hidden = true;
  painel.append(
    criar('p', '', 'Controle pelo celular'),
    codigo,
    criar('p', '', endereco.host + endereco.pathname),
    qr,
    aviso,
  );
  const tempo = criar('div', 'cr-tempo');
  tempo.hidden = true;
  const gravando = criar('div', 'cr-gravando', '● Gravando ensaio');
  gravando.hidden = true;

  document.body.append(painel, tempo, gravando);
  return { painel, codigo, qr, aviso, tempo, gravando };
}
