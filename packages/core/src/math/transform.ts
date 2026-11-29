import { mat4FromTranslationRotation, type Mat4 } from './mat4';
import {
  QUAT_IDENTITY,
  quatConjugate,
  quatMultiply,
  quatNormalize,
  quatRotate,
  type Quat,
} from './quat';
import { add3, negate3, type Vec3, ZERO3 } from './vec';

/** Rigid transform (rotation then translation): local frame → parent frame. */
export interface Transform {
  readonly position: Vec3;
  readonly rotation: Quat;
}

export const TRANSFORM_IDENTITY: Transform = { position: ZERO3, rotation: QUAT_IDENTITY };

export const transform = (position: Vec3, rotation: Quat = QUAT_IDENTITY): Transform => ({
  position,
  rotation,
});

export const transformPoint = (t: Transform, p: Vec3): Vec3 =>
  add3(quatRotate(t.rotation, p), t.position);

export const transformDirection = (t: Transform, d: Vec3): Vec3 => quatRotate(t.rotation, d);

/** `parent ∘ child`: a point in the child's frame expressed in the parent's parent frame. */
export function composeTransforms(parent: Transform, child: Transform): Transform {
  return {
    position: add3(parent.position, quatRotate(parent.rotation, child.position)),
    rotation: quatNormalize(quatMultiply(parent.rotation, child.rotation)),
  };
}

export function invertTransform(t: Transform): Transform {
  const inv = quatConjugate(t.rotation);
  return { position: negate3(quatRotate(inv, t.position)), rotation: inv };
}

export const transformToMat4 = (t: Transform): Mat4 =>
  mat4FromTranslationRotation(t.position, t.rotation);
