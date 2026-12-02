import { FramebufferTexture, LinearFilter, ShaderMaterial, Vector2, type WebGLRenderer } from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { drunkEffects } from '../player/drunk';

/** Filter the resolved canvas so the pond reflection and scene keep their usual color pipeline. */
export function createDrunkPass(renderer: WebGLRenderer) {
  const size = new Vector2();
  const uniforms = {
    frame: { value: null as FramebufferTexture | null },
    texel: { value: new Vector2() },
    time: { value: 0 }, blur: { value: 0 }, wave: { value: 0 }, chroma: { value: 0 },
  };
  const material = new ShaderMaterial({
    uniforms, depthTest: false, depthWrite: false, toneMapped: false,
    vertexShader: `
      varying vec2 screenUV;
      void main() {
        screenUV = uv;
        gl_Position = vec4(position.xy, 0., 1.);
      }`,
    fragmentShader: `
      uniform sampler2D frame;
      uniform vec2 texel;
      uniform float time, blur, wave, chroma;
      varying vec2 screenUV;
      void main() {
        vec2 radial = screenUV - .5;
        vec2 ripple = vec2(sin(screenUV.y * 12. + time * 1.3),
                           sin(screenUV.x * 9. - time * .9));
        // Express distances in units of screen height to keep the look stable across DPRs.
        vec2 unit = vec2(texel.x / texel.y, 1.);
        vec2 p = screenUV + ripple * unit * vec2(.0045, .0028) * wave;
        vec3 center = texture2D(frame, p).rgb;
        vec3 color = center;
        if (blur > 0.) {
          vec2 stepUV = blur * (radial * .011 + unit * vec2(.001, .0004));
          color = (6. * center
                 + 4. * (texture2D(frame, p - stepUV).rgb + texture2D(frame, p + stepUV).rgb)
                 + texture2D(frame, p - 2. * stepUV).rgb + texture2D(frame, p + 2. * stepUV).rgb) / 16.;
        }
        vec2 split = chroma * (unit * vec2(.0055, .0004) + radial * .002);
        color.rb = mix(color.rb, vec2(texture2D(frame, p + split).r, texture2D(frame, p - split).b), .55);
        gl_FragColor = vec4(color, 1.);
      }`,
  });
  const quad = new FullScreenQuad(material);
  return {
    draw(level: number, seconds: number) {
      if (level <= 20) return;
      const { blur, wave, chroma } = drunkEffects(level);
      if (!(blur || wave || chroma)) return;
      renderer.getDrawingBufferSize(size);
      let frame = uniforms.frame.value;
      if (!frame || frame.image.width !== size.x || frame.image.height !== size.y) {
        frame?.dispose();
        frame = new FramebufferTexture(size.x, size.y);
        frame.minFilter = frame.magFilter = LinearFilter;
        uniforms.frame.value = frame;
        uniforms.texel.value.set(1 / size.x, 1 / size.y);
      }
      uniforms.time.value = seconds;
      uniforms.blur.value = blur;
      uniforms.wave.value = wave;
      uniforms.chroma.value = chroma;
      renderer.copyFramebufferToTexture(frame);
      const { autoClear } = renderer, { autoReset } = renderer.info;
      renderer.autoClear = renderer.info.autoReset = false;
      try { quad.render(renderer); }
      finally { renderer.autoClear = autoClear; renderer.info.autoReset = autoReset; }
    },
    dispose() { uniforms.frame.value?.dispose(); material.dispose(); quad.dispose(); },
  };
}
