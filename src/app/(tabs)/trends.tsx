import { Redirect } from 'expo-router';

/** Trends removed from the app shell — send old links home. */
export default function TrendsRedirect() {
  return <Redirect href="/" />;
}
