export function isUnauthorizedError(error: Error): boolean {
  return /^401: .*Unauthorized/.test(error.message);
}

export function isPaymentRequiredError(error: Error): boolean {
  return /^403: .*Payment required/.test(error.message);
}
