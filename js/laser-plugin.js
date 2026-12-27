/** Plugin do Reveal: ponto do laser sobre o slide. Uso: Reveal.getPlugin('laser').mover(x, y) */
export function LaserPlugin() {
  let ponto;

  return {
    id: 'laser',
    init(reveal) {
      ponto = document.createElement('div');
      ponto.setAttribute('aria-hidden', 'true');
      ponto.style.cssText = `
        position: absolute; width: 22px; height: 22px; margin: -11px 0 0 -11px;
        box-sizing: border-box; border: 3px solid #ff2020; border-radius: 50%;
        box-shadow: 0 0 14px 6px rgb(255 32 32 / .55); pointer-events: none; z-index: 1000; opacity: 0;`;
      // Dentro de .slides, as porcentagens acompanham a escala que o Reveal aplica ao slide.
      reveal.getSlidesElement().append(ponto);
    },
    /** Com `vazado`, o ponto vira um anel e deixa ver o dado que está embaixo. */
    mover(x, y, vazado = false) {
      // Só desliza se já estava visível; senão o ponto cruzaria a tela ao reaparecer.
      const visivel = ponto.style.opacity === '1';
      ponto.style.transition = visivel ? 'left 60ms linear, top 60ms linear' : 'none';
      ponto.style.left = `${x * 100}%`;
      ponto.style.top = `${y * 100}%`;
      ponto.style.background = vazado ? 'transparent' : '#ff2020';
      ponto.style.opacity = '1';
    },
    piscar() {
      ponto.animate([{ transform: 'scale(1)' }, { transform: 'scale(.5)' }, { transform: 'scale(1)' }], 220);
    },
    esconder() {
      ponto.style.opacity = '0';
    },
  };
}
