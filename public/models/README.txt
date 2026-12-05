U²-Netp is the compact salient object model by Xuebin Qin and co-authors.
Project and Apache-2.0 license: https://github.com/xuebinqin/U-2-Net
ONNX conversion distributed by rembg:
https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx
SHA-256: 309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8

The generated ort-1.23.2 directory contains ONNX Runtime Web 1.23.2
from the pinned npm dependency. ONNX Runtime is released under the MIT
license: https://github.com/microsoft/onnxruntime/blob/v1.23.2/LICENSE

The optional coffee photo is a CC0 image from the existing layout assets.
Source: https://commons.wikimedia.org/wiki/File:Beans-coffee-hand-morning_(24326707285).jpg

The generated face-api directory is created by scripts/copy-background-runtime.mjs from the
@vladmandic/face-api npm package (MIT license, copied next to the models as LICENSE-face-api.txt).
It holds the TinyFaceDetector (about 190 KB) and 68-point face landmark (about 357 KB) weights from
the face-api.js project by Vincent Muhler, used by the Photo Checker. They run in the browser
with TensorFlow.js and are never sent anywhere.
