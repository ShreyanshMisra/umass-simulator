// Applied in both tree LODs ahead of shared two-tone lighting.
export const WINTER_CANOPY_VERTEX = `
  vWinterCanopy = canopy;
  vWinterNeedle = 0.0;
  #ifdef USE_INSTANCING_COLOR
    vWinterNeedle = smoothstep(.025, .075, instanceColor.g - instanceColor.r);
  #endif
`;

export const WINTER_CANOPY_VARYINGS = 'varying float vWinterCanopy, vWinterNeedle;\n';
export const WINTER_CANOPY_FRAGMENT = `
  if (uSnow > 0.0 && vWinterCanopy > .5) {
    float up = normalize(inverseTransformDirection(nonPerturbedNormal, viewMatrix)).y;
    float speckle = sin(dot(vFogWorldPos.xz, vec2(2.8, -1.6))) * cos(vFogWorldPos.y * 3.9);
    float cap = smoothstep(.18, .83, up + speckle * .17);
    vec3 winterNeedles = mix(diffuseColor.rgb * vec3(.63, .89, 1.14), vec3(.58, .70, .77), .22 + .75 * cap);
    float shade = clamp(dot(diffuseColor.rgb, vec3(.21, .72, .07)) * .5, 0., .24);
    vec3 frostedLeaves = mix(vec3(.38, .47, .51), vec3(.77, .83, .86), .28 + .57 * cap) + shade;
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(frostedLeaves, winterNeedles, vWinterNeedle), uSnow);
  }
`;
