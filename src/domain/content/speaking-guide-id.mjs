/** Public fragment, share-page slug and translation target of a validated Guide number.
 * @param {number} number
 */
export function speakingGuideId(number) {
  return `card-${String(number).padStart(2, '0')}`;
}
