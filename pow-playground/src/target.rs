//! Targets and difficulty.
//!
//! A target is a 256-bit big-endian number. A hash "solves" the puzzle when it
//! is numerically less than or equal to the target, which is the rule Bitcoin
//! uses for block headers. Regulating how many zero bits a hash needs in front
//! of it is the same thing as lowering the target.

use crate::sha256::{from_hex32, to_hex};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Target {
    bytes: [u8; 32],
}

impl Target {
    /// The easiest possible target: every 256-bit hash passes.
    pub fn max() -> Self {
        Self { bytes: [0xff; 32] }
    }

    /// Build the target that demands `bits` leading zero bits.
    ///
    /// `bits = 0` is the trivial target, `bits = n` means "hash < 2^(256-n)",
    /// so the expected number of attempts is exactly 2^n.
    pub fn from_bits(bits: u32) -> Result<Self, String> {
        if bits > 255 {
            return Err(format!("bits must be between 0 and 255, got {bits}"));
        }
        if bits == 0 {
            return Ok(Self::max());
        }
        let shift = 256 - bits; // 1..=255
        let mut bytes = [0u8; 32];
        // Place a single 1 bit at position `shift` counted from the least
        // significant end, i.e. byte (31 - shift / 8), bit (shift % 8).
        bytes[31 - (shift / 8) as usize] = 1u8 << (shift % 8);
        Ok(Self { bytes })
    }

    pub fn from_hex(text: &str) -> Result<Self, String> {
        Ok(Self {
            bytes: from_hex32(text)?,
        })
    }

    /// Does this hash satisfy the target?
    ///
    /// Both sides are big-endian fixed-width arrays, so lexicographic byte
    /// comparison is numeric comparison.
    pub fn met_by(&self, hash: &[u8; 32]) -> bool {
        hash <= &self.bytes
    }

    /// How many leading bits of a satisfying hash are guaranteed to be zero.
    pub fn leading_zero_bits(&self) -> u32 {
        let mut zeros = 0;
        for byte in self.bytes.iter() {
            if *byte == 0 {
                zeros += 8;
            } else {
                zeros += byte.leading_zeros();
                break;
            }
        }
        zeros
    }

    pub fn to_hex(&self) -> String {
        to_hex(&self.bytes)
    }

    /// Approximate value of the target as an `f64`.
    ///
    /// 2^256 is about 1.16e77, comfortably inside the f64 range, so this is
    /// safe; only the low bits are lost.
    pub fn as_f64(&self) -> f64 {
        let mut value = 0.0f64;
        for byte in self.bytes.iter() {
            value = value * 256.0 + f64::from(*byte);
        }
        value
    }

    /// Expected number of hashes before one satisfies the target.
    pub fn expected_attempts(&self) -> f64 {
        2f64.powi(256) / (self.as_f64() + 1.0)
    }

    /// Bitcoin-style difficulty relative to the hardest possible target.
    pub fn difficulty(&self) -> f64 {
        Target::max().as_f64() / (self.as_f64() + 1.0)
    }
}

impl std::fmt::Display for Target {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "0x{}", self.to_hex())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn powers_of_two() {
        assert_eq!(Target::from_bits(0).expect("bits"), Target::max());
        // 16 leading zero bits == 2^240.
        let bits16 = Target::from_bits(16).expect("bits");
        assert_eq!(bits16.to_hex(), format!("0001{}", "00".repeat(30)));
        assert_eq!(bits16.leading_zero_bits(), 16);
        // 8 leading zero bits == 2^248.
        let bits8 = Target::from_bits(8).expect("bits");
        assert_eq!(bits8.to_hex(), format!("01{}", "00".repeat(31)));
        assert!(Target::from_bits(256).is_err());
    }

    #[test]
    fn expected_work_matches_bits() {
        for bits in [1u32, 8, 16, 20, 24] {
            let target = Target::from_bits(bits).expect("bits");
            let expected = target.expected_attempts();
            let ideal = (1u64 << bits) as f64;
            assert!(
                (expected - ideal).abs() / ideal < 0.01,
                "bits={bits} expected={expected} ideal={ideal}"
            );
            assert_eq!(target.leading_zero_bits(), bits);
        }
    }

    #[test]
    fn comparison_is_numeric() {
        let target = Target::from_bits(16).expect("bits");
        let wiki = from_hex32("0000c3af42fc31103f1fdc0151fa747ff87349a4714df7cc52ea464e12dcd4e9")
            .expect("hex");
        assert!(target.met_by(&wiki));
        assert!(!Target::from_bits(20).expect("bits").met_by(&wiki));

        let too_big = from_hex32("0001ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff")
            .expect("hex");
        assert!(!target.met_by(&too_big));
    }

    #[test]
    fn hex_round_trip() {
        let target = Target::from_hex("0x0000000000000000000000000000000000000000000000000000000000010000")
            .expect("hex");
        assert_eq!(target.leading_zero_bits(), 239);
        assert_eq!(
            target.to_hex(),
            "0000000000000000000000000000000000000000000000000000000000010000"
        );
        assert!(Target::from_hex("not hex").is_err());
    }
}
