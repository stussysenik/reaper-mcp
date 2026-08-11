import Lake
open Lake DSL

package «reaper» where
  version := "0.1.0"

lean_lib «Reaper» where
  roots := #[`Pitch, `Scale, `Pattern, `Gen, `Intent, `Session, `Eval, `Proofs]
