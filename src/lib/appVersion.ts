/**
 * The app's version, shown at the bottom of Settings so a tester can say exactly which app they have.
 * The version is package.json's (1.2 = a new feature, 1.2.1 = a fix to it, 2.0 = a big redesign). The build number is
 * GitHub's run number, the same number Android shows for the APK; a website build has none.
 * Fixes made only on the server (edge functions) do not change either number.
 */
export function appVersionLabel(version: string = __APP_VERSION__, build: string = __APP_BUILD__): string {
  if (!version) return '';
  return build ? `Version ${version} (build ${build})` : `Version ${version}`;
}
