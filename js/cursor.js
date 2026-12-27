/**
 * Faz o laser agir como mouse: envia ao elemento sob o ponto os mesmos eventos que o
 * navegador enviaria. Coordenadas de 0 a 1 sobre `area`.
 */
export function criarCursor(area) {
  let alvo = null;

  function disparar(tipo, elemento, ponto, extras) {
    elemento.dispatchEvent(
      new MouseEvent(tipo, {
        bubbles: tipo !== 'mouseenter' && tipo !== 'mouseleave',
        cancelable: true,
        composed: true,
        view: window,
        clientX: ponto.x,
        clientY: ponto.y,
        ...extras,
      }),
    );
  }

  const ancestrais = (elemento) => {
    const lista = [];
    for (let el = elemento; el; el = el.parentElement) lista.push(el);
    return lista;
  };

  function trocarAlvo(novo, ponto) {
    if (novo === alvo) return;
    // O elemento antigo pode ter saído da página (um gráfico que se redesenhou).
    const antes = ancestrais(alvo);
    const depois = ancestrais(novo);
    if (alvo) disparar('mouseout', alvo, ponto, { relatedTarget: novo });
    for (const el of antes) if (!depois.includes(el)) disparar('mouseleave', el, ponto, { relatedTarget: novo });
    if (novo) disparar('mouseover', novo, ponto, { relatedTarget: alvo });
    for (const el of depois.reverse()) if (!antes.includes(el)) disparar('mouseenter', el, ponto, { relatedTarget: alvo });
    alvo = novo;
  }

  function mover(x, y) {
    const r = area.getBoundingClientRect();
    const ponto = { x: r.left + x * r.width, y: r.top + y * r.height };
    trocarAlvo(document.elementFromPoint(ponto.x, ponto.y), ponto);
    if (alvo) disparar('mousemove', alvo, ponto);
    return ponto;
  }

  return {
    mover,
    clicar(x, y) {
      const ponto = mover(x, y);
      if (!alvo) return;
      const clicado = alvo;
      disparar('mousedown', clicado, ponto, { buttons: 1, detail: 1 });
      disparar('mouseup', clicado, ponto, { detail: 1 });
      disparar('click', clicado, ponto, { detail: 1 });
    },
    sair() {
      trocarAlvo(null, { x: -1, y: -1 });
    },
  };
}
