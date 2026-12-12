use anchor_lang::prelude::*;

// Local harness placeholder only. M6.2 must select and review deployable program IDs.
declare_id!("Fg6PaFpoGXkYsidMpWTK6W2BeZ7FEfcYkg476zPFsLnS");

#[program]
pub mod terps_perps {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn local_program_id_is_declared() {
        assert_ne!(ID, Pubkey::default());
    }
}
