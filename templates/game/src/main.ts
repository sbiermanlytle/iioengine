// The page: one canvas, one game.
import { startSession } from './game/session'

const canvas = document.querySelector('canvas')
if (!canvas) throw new Error('This page has no canvas')
startSession(canvas, 1)
