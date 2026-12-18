// Switching datasets navigates to a fresh page so no in-flight queries, charts,
// workers or cached responses can carry over from the other database.
export const extended = new URLSearchParams(location.search).get('dataset') === 'extended'
export const dataset = extended ? 'extended' : 'sample'
