export function errorPage(status: number | undefined, signedIn: boolean) {
  const missing = status === 404
  return {
    title: missing ? "We can't find that page" : "Something went wrong",
    text: missing
      ? "The link may be old, or typed slightly wrong."
      : "It's a problem on our side. Please try again in a moment.",
    button: signedIn ? "Go to my trips" : "Go home",
    to: signedIn ? "/dashboard" : "/",
  }
}
