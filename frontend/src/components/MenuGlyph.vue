<template>
  <svg
    class="menu-glyph"
    viewBox="0 0 24 24"
    width="20"
    height="20"
    fill="currentColor"
    aria-hidden="true"
    focusable="false"
  >
    <path
      v-if="name === 'undo'"
      d="M12.5 8c-2.65 0-5.05.99-6.9 2.6L2 7v9h9l-3.62-3.62c1.39-1.16 3.16-1.88 5.12-1.88 3.54 0 6.55 2.31 7.6 5.5l2.37-.78C21.08 11.03 17.15 8 12.5 8z"
    />
    <g v-else-if="name === 'redo'" transform="translate(24,0) scale(-1,1)">
      <path d="M12.5 8c-2.65 0-5.05.99-6.9 2.6L2 7v9h9l-3.62-3.62c1.39-1.16 3.16-1.88 5.12-1.88 3.54 0 6.55 2.31 7.6 5.5l2.37-.78C21.08 11.03 17.15 8 12.5 8z" />
    </g>
    <!-- Nouvelle mission : document vierge + -->
    <path
      v-else-if="name === 'newMission'"
      d="M14 2H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V8l-6-6zm-1 2v5h5.5L13 4zM11 13h6v2h-6v-2zm0 4h6v2h-6v-2zM7 13h2v2H7v-2zm0 4h2v2H7v-2z"
    />
    <path v-else-if="name === 'load'" d="M10 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2zm0 4l4 4-4 4v-3H4v-2h6V8z" />
    <!-- Import JSON : flèche vers le haut dans un plateau -->
    <path
      v-else-if="name === 'importJson'"
      d="M9 16h6v-6h4l-7-7-7 7h4v6zm-4 2h14v2H5v-2z"
    />
    <!-- Générer un scénario : dé (Material “casino”) -->
    <path
      v-else-if="name === 'generateScenario'"
      d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zM7.5 18c-.83 0-1.5-.67-1.5-1.5S6.67 15 7.5 15s1.5.67 1.5 1.5S8.33 18 7.5 18zm0-9C6.67 9 6 8.33 6 7.5S6.67 6 7.5 6 9 6.67 9 7.5 8.33 9 7.5 9zm4.5 4.5c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zm4.5 4.5c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zm0-9c-.83 0-1.5-.67-1.5-1.5S15.67 6 16.5 6s1.5.67 1.5 1.5S17.33 9 16.5 9z"
    />
    <path v-else-if="name === 'save'" d="M17 3H5c-1.11 0-2 .9-2 2v14a2 2 0 002 2h14a2 2 0 002-2V7l-4-4zm-5 16c-1.66 0-3-1.34-3-3s1.34-3 3-3 3 1.34 3 3-1.34 3-3 3zm3-10H5V5h10v4z" />
    <!-- Export image carte : paysage (Material “image”) -->
    <path
      v-else-if="name === 'exportImage'"
      d="M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z"
    />
    <!-- Imprimer / PDF mission (Material print) -->
    <path
      v-else-if="name === 'exportPdf'"
      d="M19 8H5c-1.66 0-3 1.34-3 3v6h4v4h12v-4h4v-6c0-1.66-1.34-3-3-3zm-3 11H8v-5h8v5zm3-7c-.55 0-1-.45-1-1s.45-1 1-1 1 .45 1 1-.45 1-1 1zm-1-9H6v4h12V3z"
    />
    <path
      v-else-if="name === 'heart'"
      d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"
    />
    <!-- Vue carte : grille de tuiles -->
    <path
      v-else-if="name === 'editorMap'"
      d="M3 3h7v7H3V3zm11 0h7v7h-7V3zM3 14h7v7H3v-7zm11 0h7v7h-7v-7z"
    />
    <!-- Vue mission : page A4 avec lignes -->
    <path
      v-else-if="name === 'editorMission'"
      d="M7 2h7l5 5v15H7V2zm2 2v13h10V9h-5V4H9zm1.5 5h7v1.5h-7V7zm0 3h7v1.5h-7V10zm0 3h5v1.5h-5V13z"
    />
  </svg>
</template>

<script setup>
defineProps({
  name: {
    type: String,
    required: true,
    validator: (v) => ['undo', 'redo', 'newMission', 'load', 'importJson', 'generateScenario', 'save', 'exportImage', 'exportPdf', 'heart', 'editorMap', 'editorMission'].includes(v)
  }
})
</script>

<style scoped>
.menu-glyph {
  display: block;
  flex-shrink: 0;
}
</style>
