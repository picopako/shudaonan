import * as T from 'three'

// Crossed sprays keep individual needles thin even when seen against the sky.
export function pineSprays(rnd, uniforms) {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 256
  const ctx = c.getContext('2d')
  function twig(x, y, w, h, depth) {
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = depth * 1.3
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.quadraticCurveTo(x + w * 0.89, y - h * 0.26, x + w, y - h)
    ctx.stroke()
    if (depth > 1) {
      for (let j = 0; j < 5; j++) twig(x + w, y - h, (rnd() - 0.5) * depth * 23, 14 + 17 * rnd(), depth - 1)
      return
    }
    ctx.lineWidth = 1.6
    for (let k = 0; k < 66; k++) {
      const a = rnd() * 4 - 2
      const length = 17 + rnd() * 36
      ctx.beginPath()
      ctx.moveTo(x + w, y - h)
      ctx.lineTo(x + w + Math.sin(a) * length, y - h - Math.cos(a) * length)
      ctx.stroke()
    }
  }
  for (let k = 0; k < 9; k++) twig(256, 240, (k - 4) * 32, 42 + rnd() * 46 - Math.abs(k - 4) * 5, 3)
  const atlas = new T.CanvasTexture(c)
  const material = new T.ShaderMaterial({
    uniforms: { ...uniforms, sprig: { value: atlas } },
    side: T.DoubleSide,
    vertexShader: `
      varying vec2 st;
      varying vec3 pos;
      void main(){
        st=uv;
        vec4 world=modelMatrix*instanceMatrix*vec4(position,1.);
        pos=world.xyz;
        gl_Position=projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader: `
      uniform sampler2D sprig;
      uniform float night,dusk,veil;
      varying vec2 st;
      varying vec3 pos;
      void main(){
        float mask=texture2D(sprig,st).a;
        if(mask<.29)discard;
        vec3 tint=mix(vec3(.044,.082,.075),vec3(.20,.28,.19),st.y*st.y);
        vec3 mist=mix(mix(vec3(.975,.947,.873),vec3(1.,.823,.646),dusk),vec3(.337,.469,.544),night);
        float dist=length(cameraPosition-pos);
        float fog=1.-exp(-dist*.013-max(0.,cameraPosition.y-pos.y)*.051);
        gl_FragColor=vec4(mix(tint*(1.-night*.56),mist,max(fog,veil)),1.);
      }`,
  })
  return { shape: new T.PlaneGeometry(1, 1).translate(0, 0.43, 0), material }
}
