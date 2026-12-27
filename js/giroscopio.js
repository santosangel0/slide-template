// Transforma o movimento do celular em posição do laser (0 a 1).
//
// Ao começar, a posição do celular vira o centro do slide; girar o aparelho para os lados
// ou para cima e para baixo move o ponto. As contas usam a orientação completa, então
// funciona com o celular deitado, inclinado ou em pé.

const GRAUS_NA_LARGURA = 8; // giro que atravessa o slide de um lado ao outro
const PROPORCAO = 16 / 9;

const RAD = Math.PI / 180;
const limitar = (n) => Math.min(1, Math.max(0, n));
const escalar = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Eixos do celular (direita, topo, frente da tela) no sistema do mundo (z para cima). */
function eixos({ alpha, beta, gamma }) {
  const [a, b, g] = [alpha * RAD, beta * RAD, gamma * RAD];
  const [ca, sa, cb, sb, cg, sg] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(g), Math.sin(g)];
  return [
    [ca * cg - sa * sb * sg, sa * cg + ca * sb * sg, -cb * sg],
    [-cb * sa, ca * cb, sb],
    [ca * sg + sa * sb * cg, sa * sg - ca * sb * cg, cb * cg],
  ];
}

/** Devolve uma função que converte cada leitura em { x, y }, a partir da primeira. */
export function criarMira(inicial) {
  const base = eixos(inicial);
  // Direção horizontal para onde a pessoa aponta: o topo do aparelho se ele está deitado,
  // as costas se está em pé, e a combinação dos dois no meio do caminho.
  const fx = base[1][0] - base[2][0];
  const fy = base[1][1] - base[2][1];
  const tamanho = Math.hypot(fx, fy) || 1;
  const frente = [fx / tamanho, fy / tamanho, 0];
  const direita = [frente[1], -frente[0], 0];
  // A mesma direção vista pelo celular; ela gira junto com ele.
  const mira = base.map((eixo) => escalar(eixo, frente));

  let x = 0.5;
  let y = 0.5;
  let anterior = { horizontal: 0, vertical: 0 };
  return (leitura) => {
    const atual = eixos(leitura);
    const v = [0, 1, 2].map((i) => mira[0] * atual[0][i] + mira[1] * atual[1][i] + mira[2] * atual[2][i]);
    const horizontal = Math.atan2(escalar(v, direita), escalar(v, frente)) / RAD;
    const vertical = Math.asin(Math.min(1, Math.max(-1, v[2]))) / RAD;
    // Soma só a variação, como um mouse: depois de bater na borda, o ponto volta assim que
    // o giro inverte, sem precisar desfazer o excesso.
    let giro = horizontal - anterior.horizontal;
    if (giro > 180) giro -= 360;
    else if (giro < -180) giro += 360;
    x = limitar(x + giro / GRAUS_NA_LARGURA);
    y = limitar(y - ((vertical - anterior.vertical) * PROPORCAO) / GRAUS_NA_LARGURA);
    anterior = { horizontal, vertical };
    return { x, y };
  };
}

const valida = (e) => e.alpha !== null && e.beta !== null && e.gamma !== null;

/** Chama `aoDetectar` se o aparelho tiver sensor (sem ele, o navegador manda valores nulos). */
export function detectarSensor(aoDetectar) {
  const testar = (e) => {
    // A primeira leitura pode vir vazia; espera até chegar uma válida.
    if (!valida(e)) return;
    window.removeEventListener('deviceorientation', testar);
    aoDetectar();
  };
  window.addEventListener('deviceorientation', testar);
}

/** Acompanha o movimento até a função devolvida ser chamada. */
export function acompanharMovimento(aoMover) {
  let mirar = null;
  const ler = (e) => {
    if (!valida(e)) return;
    mirar ??= criarMira(e);
    aoMover(mirar(e));
  };
  window.addEventListener('deviceorientation', ler);
  return () => window.removeEventListener('deviceorientation', ler);
}
