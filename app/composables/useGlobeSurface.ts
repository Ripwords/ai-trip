import { CanvasTexture, Color, RepeatWrapping, ShaderMaterial, SRGBColorSpace } from "three"
import { drawFlatWorld, type WorldCountry } from "../utils/flat-world"
import { globePalette } from "../utils/map-palette"

export const GLOBE_TEXTURE_WIDTH = 4096
export const GLOBE_TEXTURE_HEIGHT = 2048

export function useGlobeSurface(
  countries: WorldCountry[],
  overlayHeight: number,
  fillFor?: (id: string) => string | undefined,
) {
  const { isDark } = useDarkMode()
  const palette = computed(() => globePalette(isDark.value))
  const containerRef = ref<HTMLElement | null>(null)
  const fov = ref(45)
  let observer: ResizeObserver | undefined

  // Fade only the outer edge into the rim colour. The view angle follows the
  // camera through rotation and zoom, without an overlay mesh or another pass.
  const rim = new Color(palette.value.rim)
  const map: { value: CanvasTexture | null } = { value: null }
  const material = new ShaderMaterial({
    toneMapped: false,
    uniforms: { map, rim: { value: rim } },
    vertexShader: `
      varying vec2 mapUv;
      varying float facing;
      void main() {
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        facing = dot(normalize(normalMatrix * normal), normalize(-view.xyz));
        mapUv = uv;
        gl_Position = projectionMatrix * view;
      }
    `,
    fragmentShader: `
      uniform sampler2D map;
      uniform vec3 rim;
      varying vec2 mapUv;
      varying float facing;
      void main() {
        vec3 surface = texture2D(map, mapUv).rgb;
        gl_FragColor = vec4(mix(rim, surface, smoothstep(0.0, 0.32, facing)), 1.0);
        #include <colorspace_fragment>
      }
    `,
  })

  function paintGlobe() {
    const texture = map.value
    if (!texture) return
    const ctx = texture.image.getContext("2d")!
    drawFlatWorld(ctx, GLOBE_TEXTURE_WIDTH, GLOBE_TEXTURE_HEIGHT, countries, palette.value, fillFor)
    texture.needsUpdate = true
    rim.set(palette.value.rim)
  }

  onMounted(() => {
    const canvas = document.createElement("canvas")
    canvas.width = GLOBE_TEXTURE_WIDTH
    canvas.height = GLOBE_TEXTURE_HEIGHT
    const texture = new CanvasTexture(canvas)
    texture.colorSpace = SRGBColorSpace
    texture.wrapS = RepeatWrapping
    texture.anisotropy = 4
    map.value = texture
    paintGlobe()

    // At 45° both starting cameras project a diameter just under 83% of
    // canvas height. Widen the field only where that would clip or hit a label.
    observer = new ResizeObserver(([entry]) => {
      if (!entry) return
      const { width, height } = entry.contentRect
      if (!width || height <= 2 * overlayHeight) return
      const available = Math.min(width * 0.92, height - 2 * overlayHeight)
      const scale = Math.max(1, (height * 0.83) / available)
      fov.value = (360 / Math.PI) * Math.atan(Math.tan(Math.PI / 8) * scale)
    })
    if (containerRef.value) observer.observe(containerRef.value)
  })

  watch(palette, paintGlobe)
  onUnmounted(() => {
    observer?.disconnect()
    map.value?.dispose()
    material.dispose()
  })

  return { palette, material, paintGlobe, containerRef, fov }
}
