<script setup lang="ts">
import { Separator } from "../ui/separator";
</script>

<template>
  <!-- Hidden at the end of the header and right after another separator, so a group without buttons leaves no line. -->
  <Separator
    orientation="vertical"
    class="mx-1 h-4 self-center! last:hidden [[data-slot=separator]+&]:hidden"
  />
</template>
