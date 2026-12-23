import { onBeforeUnmount, ref, type Ref } from "vue";

export default function useSettingsDraft(dirty: Readonly<Ref<boolean>>, busy: Readonly<Ref<boolean>>) {
  const leavePending = ref(false);
  let pending: Promise<boolean> | undefined;
  let resolvePending: ((leave: boolean) => void) | undefined;

  function requestLeave() {
    if (busy.value) return Promise.resolve(false);
    if (pending) return pending;
    if (!dirty.value) return Promise.resolve(true);
    leavePending.value = true;
    pending = new Promise<boolean>(resolve => { resolvePending = resolve; });
    return pending;
  }

  function finishLeave(leave: boolean) {
    const resolve = resolvePending;
    pending = undefined;
    resolvePending = undefined;
    leavePending.value = false;
    resolve?.(leave);
  }

  onBeforeUnmount(() => finishLeave(false));

  return { leavePending, requestLeave, finishLeave };
}
