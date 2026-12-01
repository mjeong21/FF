const DB = 'probation-review-demo';

function database() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('reviews', { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function transact(mode, action) {
  const db = await database();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('reviews', mode);
      const request = action(tx.objectStore('reviews'));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('저장이 취소되었습니다.'));
    });
  } finally {
    db.close();
  }
}

export const loadReviews = () => transact('readonly', (store) => store.getAll());
export const saveReview = (review) => transact('readwrite', (store) => store.put(review));
