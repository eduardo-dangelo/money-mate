import { Redirect } from 'expo-router';

/** Former Files tab — accounts live on `/accounts`. */
export default function FilesRedirect() {
  return <Redirect href="/accounts" />;
}
