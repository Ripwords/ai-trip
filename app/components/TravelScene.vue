<script setup lang="ts">
import { createScene, type SceneKind } from "../utils/travel-scene"

const { kind, band = false } = defineProps<{
  kind: SceneKind
  /** Stay a strip along the top on wide screens too, instead of moving to the right half. */
  band?: boolean
}>()

const PIXEL = 2
const FPS = 12

const { isDark } = useDarkMode()
const reducedMotion = useReducedMotion()
const root = useTemplateRef<HTMLElement>("root")
const canvas = useTemplateRef<HTMLCanvasElement>("canvas")
const inView = ref(false)
const drawn = ref(false)

let seconds = 2
let paint: (() => void) | null = null

function setScene() {
  const pen = canvas.value?.getContext("2d", { willReadFrequently: true })
  if (!root.value || !canvas.value || !pen) return
  const width = Math.ceil(root.value.clientWidth / PIXEL)
  const height = Math.ceil(root.value.clientHeight / PIXEL)
  if (!width || !height) return

  canvas.value.width = width
  canvas.value.height = height
  canvas.value.style.width = `${width * PIXEL}px`
  canvas.value.style.height = `${height * PIXEL}px`

  const scene = createScene(kind, { width, height, dark: isDark.value })
  scene.paintBackdrop(pen)
  const backdrop = pen.getImageData(0, 0, width, height)
  paint = () => {
    pen.putImageData(backdrop, 0, 0)
    scene.paintFrame(pen, seconds)
  }
  paint()
  drawn.value = true
}

watch([() => kind, isDark], setScene, { flush: "post" })

watch([inView, reducedMotion], ([visible, still], _, onCleanup) => {
  if (!visible || still) return
  const timer = setInterval(() => {
    if (document.hidden) return
    seconds += 1 / FPS
    paint?.()
  }, 1000 / FPS)
  onCleanup(() => clearInterval(timer))
})

let resize: ResizeObserver | null = null
let visibility: IntersectionObserver | null = null

onMounted(() => {
  resize = new ResizeObserver(setScene)
  resize.observe(root.value!)
  visibility = new IntersectionObserver((entries) => {
    inView.value = entries.at(-1)!.isIntersecting
  })
  visibility.observe(root.value!)
})
onBeforeUnmount(() => {
  resize?.disconnect()
  visibility?.disconnect()
})
</script>

<template>
  <div
    ref="root"
    aria-hidden="true"
    class="travel-scene pointer-events-none absolute inset-x-0 top-0 overflow-hidden transition-opacity duration-500"
    :class="[
      band ? 'h-32' : 'travel-scene-side h-28 sm:bottom-0 sm:left-auto sm:h-auto sm:w-3/5',
      drawn ? 'opacity-100' : 'opacity-0',
    ]"
  >
    <canvas ref="canvas" class="block max-w-none" />
  </div>
</template>

<style scoped>
.travel-scene {
  mask-image: linear-gradient(to bottom, #000 60%, transparent);
}

.travel-scene canvas {
  image-rendering: pixelated;
}

@media (width >= 40rem) {
  .travel-scene-side {
    mask-image: linear-gradient(to right, transparent 4%, #000 60%);
  }
}
</style>
