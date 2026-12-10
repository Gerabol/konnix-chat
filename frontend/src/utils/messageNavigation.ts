/** A rolagem programática até uma mensagem não deve iniciar paginação. */
export function shouldLoadPreviousOnScroll(targetMessageId: string | null, scrollTop: number, threshold: number): boolean {
  return targetMessageId === null && scrollTop <= threshold
}
