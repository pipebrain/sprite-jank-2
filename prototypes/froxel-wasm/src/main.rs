// Host executable for comparing the same port natively before testing its WASM build.
// Accept one fixture input per line and emit the full result as JSON Lines.
use std::io::{self, BufRead, Write};
fn main() -> io::Result<()> {
    let mut out = io::stdout().lock();
    for line in io::stdin().lock().split(b'\n') {
        out.write_all(&spritejank_carve::carve(&line?))?;
        out.write_all(b"\n")?;
    }
    Ok(())
}
