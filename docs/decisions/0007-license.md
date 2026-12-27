# 7. Which license to publish under

**Open. Must be resolved before any distribution**: before the repository becomes public, a package or
binary is released, or code is given to anyone outside the project.

**Why it blocks.** The repository contains the MIT license as a placeholder. Permission granted with a
distributed version cannot be taken back, and changing the license later needs the consent of every
contributor.

**Goals**

- Anyone may run a node and take part in the network, including companies.
- Anyone may write a compatible implementation.
- Nobody should be able to take this code, remove its transparency and offer it as the same thing.
- The project does not seek patents.

**The project's view on copying.** We are not worried about others copying the idea or the name. The network
should win by coordinating people better than companies do, not by keeping others out. This makes the third
goal above about transparency for the people who use the software, not about preventing competition, and it
lowers the priority of the trademark question below. It does not decide the license.

**Options for the code**

- **MIT:** simplest and most widely accepted. Allows closed, modified versions, so it misses the third goal.
- **Apache-2.0:** like MIT, with an explicit patent grant. Also allows closed versions.
- **MPL-2.0:** changes to existing files must be shared when distributed. Closed additions remain possible.
- **AGPL-3.0:** modified versions must offer their source to the people who receive them or use them over a
  network. Closest to the third goal. Some companies avoid it.

**Current leaning, not a decision.** AGPL-3.0 for the code, and a permissive license for the specification,
schemas and test vectors so that independent implementations stay possible.

**To research**

- Does AGPL-3.0 cover an employer that offers a modified version only to its own employees?
- Would AGPL-3.0 discourage the communities and companies the network needs?
- How should the specification be licensed, including patents?
- Is a trademark needed, since a license does not reliably stop others from using the name? Who would hold it?
- Is the name Handslag free of conflicting trademarks and domains?
- Should contributors sign off their work (DCO), and who holds the copyright?

Get legal advice before deciding.
