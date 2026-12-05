//! #1096: a step of degrees of the scale. The same table is checked in the page
//! (`web/src/lib/scale.test.ts`), which predicts what the command does.

use project::{Scale, ScaleMode, step_degrees};

const C_MAJOR: Scale = Scale {
    root: 0,
    mode: ScaleMode::Major,
};
const E_MINOR: Scale = Scale {
    root: 4,
    mode: ScaleMode::NaturalMinor,
};
const C_PENTA: Scale = Scale {
    root: 0,
    mode: ScaleMode::MajorPentatonic,
};
const A_BLUES: Scale = Scale {
    root: 9,
    mode: ScaleMode::Blues,
};
const C_LOCRIAN: Scale = Scale {
    root: 0,
    mode: ScaleMode::Locrian,
};
const D_DORIAN: Scale = Scale {
    root: 2,
    mode: ScaleMode::Dorian,
};

/// (scale, pitch, degrees, expected)
#[allow(clippy::type_complexity)]
const TABLE: &[(Option<Scale>, u8, i32, Option<u8>)] = &[
    // On the scale: along its degrees, across the octave.
    (Some(C_MAJOR), 60, 1, Some(62)),
    (Some(C_MAJOR), 64, 1, Some(65)),
    (Some(C_MAJOR), 71, 1, Some(72)),
    (Some(C_MAJOR), 60, 7, Some(72)),
    (Some(C_MAJOR), 60, -1, Some(59)),
    (Some(C_MAJOR), 60, -7, Some(48)),
    (Some(C_MAJOR), 60, 0, Some(60)),
    // The mode changes the steps: E, then G (a minor third) in E minor.
    (Some(E_MINOR), 64, 1, Some(66)),
    (Some(E_MINOR), 66, 1, Some(67)),
    (Some(E_MINOR), 71, -2, Some(67)),
    (Some(D_DORIAN), 62, 2, Some(65)),
    // Fewer or more than seven degrees.
    (Some(C_PENTA), 64, 1, Some(67)),
    (Some(C_PENTA), 69, 1, Some(72)),
    (Some(C_PENTA), 60, 5, Some(72)),
    (Some(A_BLUES), 69, 1, Some(72)),
    (Some(A_BLUES), 76, -6, Some(64)),
    // Out of the scale: it follows the scale note above it, at the same distance, never
    // put back in.
    (Some(C_MAJOR), 61, 1, Some(63)),
    (Some(C_MAJOR), 61, -1, Some(59)),
    (Some(C_MAJOR), 66, 1, Some(68)),
    (Some(C_MAJOR), 70, 2, Some(73)),
    (Some(E_MINOR), 63, 1, Some(65)),
    (Some(C_PENTA), 65, 1, Some(67)),
    // Above the top of the scale's notes, it follows the last one.
    (Some(C_MAJOR), 126, -1, Some(124)),
    (Some(C_LOCRIAN), 127, -1, Some(126)),
    (Some(C_LOCRIAN), 127, 1, None),
    // Leaving the keyboard: refused, never clamped.
    (Some(C_MAJOR), 127, 1, None),
    (Some(C_MAJOR), 0, -1, None),
    (Some(C_MAJOR), 60, 100, None),
    (Some(C_MAJOR), 60, i32::MAX, None),
    (Some(C_MAJOR), 60, i32::MIN, None),
    (Some(C_MAJOR), 1, -1, None),
    // No scale: a degree is a semitone.
    (None, 60, 1, Some(61)),
    (None, 60, -60, Some(0)),
    (None, 127, 1, None),
    (None, 0, i32::MIN, None),
];

#[test]
fn degrees_follow_the_scale_and_a_note_out_of_it_follows_its_neighbour() {
    for &(scale, pitch, degrees, expected) in TABLE {
        assert_eq!(
            step_degrees(scale, pitch, degrees),
            expected,
            "{scale:?} {pitch} by {degrees}"
        );
    }
}

#[test]
fn a_step_and_its_opposite_are_inverse_on_the_scale() {
    for mode in ScaleMode::ALL {
        let scale = Scale { root: 3, mode };
        for pitch in (0..=127u8).filter(|p| scale.contains(*p)) {
            for degrees in -9..=9 {
                if let Some(to) = step_degrees(Some(scale), pitch, degrees) {
                    assert!(scale.contains(to), "{mode:?} {pitch} {degrees}");
                    assert_eq!(step_degrees(Some(scale), to, -degrees), Some(pitch));
                }
            }
        }
    }
}
