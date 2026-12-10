// Generated landscape. The PNG contains a fictional GPS tag and a comment.
const SAMPLE_PNG =
  'iVBORw0KGgoAAAANSUhEUgAAADAAAAAgCAIAAADbtmxLAAAAaGVYSWZJSSoACAAAAAEAJYgEAAEAAAAaAAAAAAAAAAQAAQACAAIAAABOAAAAAgAFAAMAAABQAAAAAwACAAIAAABFAAAABAAFAAMAAABQAAAAAAAAAAAAAAABAAAAAAAAAAEAAAAAAAAAAQAAACN58HEAAAAqdEVYdENvbW1lbnQARmljdGlvbmFsIHNhbXBsZSwgbm90IGEgcmVhbCBwaG90b2hWaWwAAACUSURBVHja7dTBCYAwEETR6cUuvAuerEfswb60AsvRQ0CDxGCysyTKwr/vu8xiXreqgoEMFGxfer/CoJsmbjKQgb4Aqm5lWn+onUZXFaBTo21CKkWbhWyNkgnZFCUW5BquCXIKlwWihmJC0w0uikbOukB+BU1hEBHHB8lxLynuRBpIgosg/PJBGbgnBB9EzEAG+h3oAMVX+OUiKyasAAAAAElFTkSuQmCC';

export function makeMetadataSample() {
  const bytes = Uint8Array.from(atob(SAMPLE_PNG), (character) => character.charCodeAt(0));
  return new File([bytes], 'fictional-location-demo.png', { type: 'image/png' });
}
