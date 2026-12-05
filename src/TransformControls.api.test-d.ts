import { describe, expectTypeOf, it } from 'vitest'
import type { Controls } from 'three/webgpu'
import type * as Three from 'three/addons/controls/TransformControls.js'
import type { TransformControls, TransformControlsEventMap, TransformControlsMode } from './index.js'

/** `@types/three` declares `minX` as `minx`. */
type ThreeControls = Omit<Three.TransformControls, 'minx'> & {minX: number}

type MethodName = {[Key in keyof ThreeControls]: ThreeControls[Key] extends (...args: never[]) => unknown ? Key : never}[keyof ThreeControls]
type FieldName = Exclude<keyof ThreeControls, MethodName>
/** `Controls`' own, over the same events (both pass their controls to listeners, `@types/three`'s carrying `minx`). */
type Listening = 'addEventListener' | 'hasEventListener' | 'removeEventListener'
/** Methods returning the controls or its helper, whose `@types/three` types carry `minx`. */
type CarryingControls = 'attach' | 'detach' | 'getHelper'
type Arguments<T, Key extends keyof T> = T[Key] extends (...args: infer Args) => unknown ? Args : never
type Returned<T, Key extends keyof T> = T[Key] extends (...args: never[]) => infer Result ? Result : never

/** `true` per name that fits, else the name (tuples, as methods' parameters are bivariant). */
type FittingFields = {[Key in FieldName]: [TransformControls[Key]] extends [ThreeControls[Key]] ? [ThreeControls[Key]] extends [TransformControls[Key]] ? true : Key : Key}
type AcceptingMethods = {[Key in Exclude<MethodName, Listening>]: [Arguments<ThreeControls, Key>] extends [Arguments<TransformControls, Key>] ? true : Key}
type ReturningMethods = {[Key in Exclude<MethodName, Listening | CarryingControls>]: [Returned<TransformControls, Key>] extends [Returned<ThreeControls, Key>] ? true : Key}

describe('TransformControls types, against @types/three\'s', () => {
  it('has the same public members, its fields of the same types', () => {
    expectTypeOf<keyof TransformControls>().toEqualTypeOf<keyof ThreeControls>()
    expectTypeOf<FittingFields[FieldName]>().toEqualTypeOf<true>()
  })

  it('takes three\'s arguments, returning what three\'s returns', () => {
    expectTypeOf<ConstructorParameters<typeof TransformControls>>().toEqualTypeOf<ConstructorParameters<typeof Three.TransformControls>>()
    expectTypeOf<AcceptingMethods[Exclude<MethodName, Listening>]>().toEqualTypeOf<true>()
    expectTypeOf<ReturningMethods[Exclude<MethodName, Listening | CarryingControls>]>().toEqualTypeOf<true>()
  })

  it('has the same events and modes', () => {
    expectTypeOf<TransformControls>().toExtend<Controls<TransformControlsEventMap>>()
    expectTypeOf<keyof TransformControlsEventMap>().toEqualTypeOf<keyof Three.TransformControlsEventMap>()
    expectTypeOf<TransformControlsEventMap['mouseDown']>().toEqualTypeOf<Three.TransformControlsEventMap['mouseDown']>()
    expectTypeOf<TransformControlsMode>().toEqualTypeOf<Three.TransformControlsMode>()
  })
})
