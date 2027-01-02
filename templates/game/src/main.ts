// The page: one canvas, one game. This file connects the layers: the session in game/ is handed
// the picture render/ makes, so neither imports the other.
import { startSession } from './game/session'
import { createPicture } from './render/picture'

const canvas = document.querySelector('canvas')
if (!canvas) throw new Error('This page has no canvas')
startSession(canvas, createPicture(canvas), 1)
