/** How to add the extension to this Chrome. It is not in the Chrome Web Store. */
export function ExtensionSteps() {
	return (
		<ol
			aria-label="Install the extension"
			className="flex list-decimal flex-col gap-1 pl-5 text-left text-sm text-muted-foreground"
		>
			<li>
				In the project folder, run <code className="font-mono">pnpm build:extension</code>.
			</li>
			<li>
				In Chrome, open <code className="font-mono">chrome://extensions</code> and turn on Developer
				mode.
			</li>
			<li>
				Click Load unpacked and pick <code className="font-mono">extension/.output/chrome-mv3</code>
				.
			</li>
			<li>Reload this page.</li>
		</ol>
	);
}
