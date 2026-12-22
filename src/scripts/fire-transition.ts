const vertexSource = `
  attribute vec2 position;

  void main() {
    gl_Position = vec4(position, 0.0, 1.0);
  }
`;

const fragmentSource = `
  precision highp float;

  uniform vec2 resolution;
  uniform float progress;

  float hash(vec2 cell) {
    vec3 p = fract(vec3(cell.xyx) * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  float noise(vec2 point) {
    vec2 cell = floor(point);
    vec2 f = fract(point);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(cell), hash(cell + vec2(1.0, 0.0)), f.x),
      mix(hash(cell + vec2(0.0, 1.0)), hash(cell + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  float turbulence(vec2 point) {
    return 0.53 * noise(point)
         + 0.27 * noise(point * 2.03 + 7.2)
         + 0.13 * noise(point * 4.13 + 13.9)
         + 0.07 * noise(point * 8.27 + 3.5);
  }

  void main() {
    vec2 uv = gl_FragCoord.xy / resolution;
    vec2 point = vec2(gl_FragCoord.x / resolution.y, uv.y);
    float time = progress * 1.16;

    // Advect the noise upwards to keep the tongues curling as the front rises.
    vec2 flow = point * vec2(6.8, 2.4) - vec2(time * 0.55, time * 3.4);
    float curl = noise(flow * 0.6 + 4.0);
    float folds = turbulence(flow + vec2(curl * 1.75, 0.0));
    float detail = turbulence(flow * vec2(1.65, 1.22) + vec2(folds * 1.45, -time));

    float rise = mix(-0.38, 1.37, smoothstep(0.08, 0.9, progress));
    float depth = rise - uv.y + (folds - 0.49) * 0.64 + (detail - 0.5) * 0.18;
    float edge = smoothstep(-0.11, 0.07, depth);
    float cover = smoothstep(-0.055, 0.135, depth);
    float heat = edge * (1.0 - smoothstep(0.14, 0.72, depth));
    heat *= 0.27 + 1.07 * detail + 0.3 * folds;

    vec3 ash = vec3(0.034, 0.008, 0.004);
    vec3 color = mix(ash, vec3(0.65, 0.049, 0.009), smoothstep(0.03, 0.37, heat));
    color = mix(color, vec3(1.0, 0.27, 0.025), smoothstep(0.32, 0.69, heat));
    color = mix(color, vec3(1.0, 0.83, 0.37), smoothstep(0.64, 1.04, heat));

    // Sparks lift ahead of the moving edge and disappear as the scene burns out.
    vec2 sparks = point * vec2(28.0, 20.0) - vec2(time * 2.5, time * 11.0);
    vec2 cell = floor(sparks);
    vec2 offset = vec2(hash(cell + 3.8), hash(cell + 9.4)) * 0.64 + 0.18;
    float ember = 1.0 - smoothstep(0.016, 0.086,
      length((fract(sparks) - offset) * vec2(1.0, 0.66)));
    ember *= step(0.67, hash(cell)) * smoothstep(-0.34, -0.10, depth);
    ember *= 1.0 - smoothstep(-0.035, 0.12, depth);
    color = mix(color, vec3(1.0, 0.69, 0.27), ember);

    float extinguished = smoothstep(0.86, 1.0, progress);
    gl_FragColor = vec4(mix(color, ash, extinguished), max(cover, ember));
  }
`;

export function createFireRenderer(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl', { antialias: false, premultipliedAlpha: false });
  if (!gl) return null;

  const compile = (type: number, source: string) => {
    const shader = gl.createShader(type);
    if (!shader) return null;

    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;

    gl.deleteShader(shader);
    return null;
  };

  const program = gl.createProgram();
  const vertex = compile(gl.VERTEX_SHADER, vertexSource);
  const fragment = compile(gl.FRAGMENT_SHADER, fragmentSource);
  if (program && vertex && fragment) {
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
  }
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!program || !gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }

  const triangle = gl.createBuffer();
  if (!triangle) {
    gl.deleteProgram(program);
    return null;
  }

  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, triangle);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, 'position');
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

  const resolution = gl.getUniformLocation(program, 'resolution');
  const progress = gl.getUniformLocation(program, 'progress');

  return (value: number) => {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;

    const scale = Math.min(0.75, 900 / width, 540 / height);
    const renderWidth = Math.ceil(width * scale);
    const renderHeight = Math.ceil(height * scale);
    if (canvas.width !== renderWidth || canvas.height !== renderHeight) {
      canvas.width = renderWidth;
      canvas.height = renderHeight;
    }

    gl.viewport(0, 0, renderWidth, renderHeight);
    gl.uniform2f(resolution, renderWidth, renderHeight);
    gl.uniform1f(progress, value);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}
