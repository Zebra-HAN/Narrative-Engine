# Popup backdrops

Use the shared `.popup-backdrop` class on custom modal overlays. Native modal dialogs inherit the shared `dialog::backdrop` style. Dim the underlying screen with the shared scrim. Do not apply backdrop blur or blur the underlying screen.

For horizontal swipe dismissal, drive the scrim with `popupBackdropOpacity` and `setPopupBackdrop`. Use the popup's actual displacement and exit distance, including during reversal. Keep the motion and scrim on the same timing during release or cancellation. Reset temporary styles when the popup closes.
