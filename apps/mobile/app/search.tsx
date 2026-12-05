import React from "react";
import { Redirect } from "expo-router";

/** Top-level /search redirects into the Search tab. */
export default function SearchRedirect() {
  return <Redirect href="/(tabs)/search" />;
}
